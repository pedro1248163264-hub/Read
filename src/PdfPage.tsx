import { useEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject, ReactNode } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Annotation } from "./content";
import type { OcrPage } from "./ocr";
import { getDocument, TextLayer } from "./pdf-engine";
import { TranslateTree } from "./i18n";

const highlightColors = ["ink-yellow", "ink-green", "ink-pink", "ink-blue", "ink-lavender"];
const maxCanvasPixels = 16_777_216;
const maxCanvasDimension = 8192;

function reflowParagraphs(items: unknown[]) {
  type TextItem = {
    str: string;
    transform: number[];
    width: number;
    height: number;
    hasEOL?: boolean;
  };
  const lines: Array<{ text: string; y: number; endX: number; height: number; endOfLine: boolean }> = [];
  for (const candidate of items) {
    if (!candidate || typeof candidate !== "object" || !("str" in candidate)) continue;
    const item = candidate as TextItem;
    if (!item.str.trim() || !Array.isArray(item.transform) || item.transform.length < 6) continue;
    const y = item.transform[5];
    const x = item.transform[4];
    const height = Math.max(Math.abs(item.height), Math.abs(item.transform[3]), 8);
    const line = lines.at(-1);
    const sameLine = line && !line.endOfLine && Math.abs(y - line.y) <= Math.max(2, height * 0.32);
    if (sameLine) {
      const gap = x - line.endX;
      const needsSpace = gap > height * 0.12 && !/\s$/.test(line.text);
      line.text += `${needsSpace ? " " : ""}${item.str}`;
      line.endX = x + item.width;
      line.endOfLine = Boolean(item.hasEOL);
      line.height = Math.max(line.height, height);
    } else {
      lines.push({ text: item.str, y, endX: x + item.width, height, endOfLine: Boolean(item.hasEOL) });
    }
  }

  const paragraphs: string[] = [];
  let current = "";
  let previous: (typeof lines)[number] | undefined;
  for (const line of lines) {
    const paragraphBreak =
      previous && Math.abs(previous.y - line.y) > Math.max(previous.height, line.height) * 1.55;
    if (paragraphBreak && current.trim()) {
      paragraphs.push(current.replace(/\s+/g, " ").trim());
      current = "";
    }
    current += `${current ? " " : ""}${line.text}`;
    previous = line;
  }
  if (current.trim()) paragraphs.push(current.replace(/\s+/g, " ").trim());
  return paragraphs;
}

function findPassageOffset(text: string, passage: string, preferred?: number) {
  let cursor = 0;
  let match = -1;
  let distance = Number.POSITIVE_INFINITY;
  while ((cursor = text.indexOf(passage, cursor)) >= 0) {
    if (preferred === undefined) return cursor;
    const nextDistance = Math.abs(cursor - preferred);
    if (nextDistance < distance) {
      match = cursor;
      distance = nextDistance;
    }
    cursor += 1;
  }
  return match;
}

function paintHighlights(layer: TextLayer, annotations: Annotation[]) {
  const spans = layer.textDivs;
  for (const span of spans) {
    span.classList.remove("pdf-highlight", ...highlightColors);
    delete span.dataset.pdfStart;
    delete span.dataset.pdfEnd;
  }
  const ranges: Array<{ start: number; end: number; span: HTMLElement }> = [];
  let pageText = "";
  layer.textContentItemsStr.forEach((raw, index) => {
    const text = raw.replace(/\s+/g, " ").trim();
    if (!text || !spans[index]) return;
    if (pageText) pageText += " ";
    const start = pageText.length;
    pageText += text;
    spans[index].dataset.pdfStart = String(start);
    spans[index].dataset.pdfEnd = String(pageText.length);
    ranges.push({ start, end: pageText.length, span: spans[index] });
  });
  const searchablePageText = pageText.toLowerCase();
  for (const annotation of annotations) {
    const passage = annotation.passage.replace(/\s+/g, " ").trim().toLowerCase();
    if (!passage) continue;
    const savedOffset =
      Number.isFinite(annotation.offset) && (annotation.offset ?? -1) >= 0
        ? annotation.offset
        : undefined;
    const start = findPassageOffset(searchablePageText, passage, savedOffset);
    if (start < 0) continue;
    const end = start + passage.length;
    for (const range of ranges) {
      if (range.end <= start || range.start >= end) continue;
      range.span.classList.add("pdf-highlight", `ink-${annotation.color}`);
    }
  }
}

function markedText(text: string, annotations: Annotation[]) {
  const matches = annotations
    .filter((annotation) => annotation.kind === "highlight" && annotation.passage)
    .map((annotation) => ({ annotation, start: text.indexOf(annotation.passage) }))
    .filter((item) => item.start >= 0)
    .sort((a, b) => a.start - b.start);
  const parts: ReactNode[] = [];
  let offset = 0;
  for (const item of matches) {
    if (item.start < offset) continue;
    parts.push(text.slice(offset, item.start));
    parts.push(
      <mark className={`ink-${item.annotation.color}`} key={item.annotation.id}>
        {item.annotation.passage}
      </mark>,
    );
    offset = item.start + item.annotation.passage.length;
  }
  parts.push(text.slice(offset));
  return parts;
}

export default function PdfPage({
  url,
  page,
  fit,
  zoom,
  theme,
  onPageCount,
  articleRef,
  onSelect,
  annotations,
  onTurn,
  canTurnBack,
  canTurnForward,
  customColors,
  viewMode,
  readingStyle,
  language,
  ocrText,
  onRequestOCR,
  onUseOriginal,
  ocrBusy,
  ocrProgress,
}: {
  url: string;
  page: number;
  fit: string;
  zoom: number;
  theme: string;
  onPageCount: (count: number) => void;
  articleRef: RefObject<HTMLElement | null>;
  onSelect: () => void;
  annotations: Annotation[];
  onTurn: (direction: number) => void;
  canTurnBack: boolean;
  canTurnForward: boolean;
  customColors: boolean;
  viewMode: string;
  readingStyle: CSSProperties;
  language: string;
  ocrText?: OcrPage;
  onRequestOCR: () => void;
  onUseOriginal: () => void;
  ocrBusy: boolean;
  ocrProgress: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const textTaskRef = useRef<TextLayer | null>(null);
  const lastWheelTurn = useRef(0);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState("");
  const [textReady, setTextReady] = useState(0);
  const [reflowedText, setReflowedText] = useState<string[]>([]);
  const [reflowLoading, setReflowLoading] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [preferOcr, setPreferOcr] = useState(false);

  useEffect(() => {
    if (!host.current?.parentElement) return;
    const element = host.current.parentElement;
    let timer = 0;
    let frame = 0;
    const measure = () => {
      if (element.isConnected) setSize({ width: element.clientWidth, height: element.clientHeight });
    };
    const scheduleMeasure = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 90);
    };
    const measureAfterFullscreen = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(measure);
      });
    };
    const observer = new ResizeObserver(() => {
      scheduleMeasure();
    });
    observer.observe(element);
    window.addEventListener("resize", scheduleMeasure);
    document.addEventListener("fullscreenchange", measureAfterFullscreen);
    measure();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", scheduleMeasure);
      document.removeEventListener("fullscreenchange", measureAfterFullscreen);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const task = getDocument(url);
    setPdf(null);
    setError("");
    task.promise
      .then((document) => {
        if (cancelled) return;
        setPdf(document);
        onPageCount(document.numPages);
      })
      .catch(() => {
        if (!cancelled) setError("This PDF could not be opened.");
      });
    return () => {
      cancelled = true;
      void task.destroy().catch(() => {});
    };
  }, [url, onPageCount]);

  useEffect(() => {
    if (viewMode === "Reflowable text" || !pdf || !host.current || !canvas.current || !textLayer.current || !size.width) return;
    let cancelled = false;
    let renderTask: RenderTask | undefined;
    let textTask: TextLayer | undefined;
    const draw = async () => {
      try {
        const pdfPage = await pdf.getPage(page);
        if (cancelled || !host.current || !canvas.current || !textLayer.current) return;
        const base = pdfPage.getViewport({ scale: 1 });
        const widthScale = Math.max(0.25, (size.width - 48) / base.width);
        const heightScale = Math.max(0.25, (size.height - 68) / base.height);
        const scale =
          fit === "Fit page"
            ? Math.min(widthScale, heightScale)
            : fit === "Custom zoom"
              ? zoom / 100
              : fit === "Crop margins"
                ? widthScale * Math.max(1.25, zoom / 100)
                : widthScale;
        const viewport = pdfPage.getViewport({ scale });
        const outputScale = Math.min(
          window.devicePixelRatio || 1,
          Math.sqrt(maxCanvasPixels / (viewport.width * viewport.height)),
          maxCanvasDimension / viewport.width,
          maxCanvasDimension / viewport.height,
        );
        const target = canvas.current;
        const layer = textLayer.current;
        target.width = Math.floor(viewport.width * outputScale);
        target.height = Math.floor(viewport.height * outputScale);
        target.style.width = `${viewport.width}px`;
        target.style.height = `${viewport.height}px`;
        layer.replaceChildren();
        layer.style.width = `${viewport.width}px`;
        layer.style.height = `${viewport.height}px`;
        layer.style.setProperty("--total-scale-factor", String(scale));
        const context = target.getContext("2d");
        if (!context) throw new Error("Canvas unavailable");
        renderTask = pdfPage.render({
          canvas: target,
          canvasContext: context,
          viewport,
          transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined,
        });
        await renderTask.promise;
        textTask = new TextLayer({
          textContentSource: pdfPage.streamTextContent(),
          container: layer,
          viewport,
        });
        await textTask.render();
        if (!cancelled) {
          textTaskRef.current = textTask;
          setError("");
          setTextReady((version) => version + 1);
        }
      } catch {
        if (!cancelled) setError("This PDF could not be rendered.");
      }
    };
    void draw();
    return () => {
      cancelled = true;
      renderTask?.cancel();
      textTask?.cancel();
      if (textTaskRef.current === textTask) textTaskRef.current = null;
    };
  }, [pdf, page, fit, zoom, size, viewMode]);

  useEffect(() => {
    if (!pdf || viewMode !== "Reflowable text") {
      setReflowedText([]);
      setReflowLoading(false);
      if (pdf) setError("");
      return;
    }
    let cancelled = false;
    setError("");
    setReflowLoading(true);
    setReflowedText([]);
    pdf
      .getPage(page)
      .then((pdfPage) => pdfPage.getTextContent())
      .then((content) => {
        if (!cancelled) {
          const extracted = reflowParagraphs(content.items);
          const recognized = ocrText?.text
            ? ocrText.text.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean)
            : [];
          setReflowedText(preferOcr && recognized.length ? recognized : extracted.length ? extracted : recognized);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Text could not be extracted from this PDF page.");
      })
      .finally(() => {
        if (!cancelled) setReflowLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pdf, page, viewMode, ocrText, preferOcr]);

  useEffect(() => setPreferOcr(false), [page, url]);

  useEffect(() => {
    const layer = textTaskRef.current;
    if (layer) paintHighlights(layer, annotations);
  }, [annotations, textReady]);

  return (
    <TranslateTree language={language}>
    <div
      ref={(node) => {
        host.current = node;
        articleRef.current = node;
      }}
      className={`pdf-site-page pdf-theme-${theme} ${customColors ? "pdf-custom-colors" : ""}`}
      style={readingStyle}
      onMouseUp={onSelect}
      onWheel={(event) => {
        const delta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
        if (Math.abs(delta) < 36) return;
        event.preventDefault();
        if (Date.now() - lastWheelTurn.current < 450) return;
        lastWheelTurn.current = Date.now();
        onTurn(delta > 0 ? 1 : -1);
      }}
      onKeyUp={(e) => {
        if (e.shiftKey) onSelect();
      }}
    >
      {error ? (
        <p role="alert">{error}</p>
      ) : !pdf ? (
        <p className="pdf-loading" role="status">Loading PDF…</p>
      ) : viewMode === "Reflowable text" ? (
        reflowLoading ? (
          <p className="pdf-loading" role="status">Preparing reflowable text…</p>
        ) : reflowedText.length ? (
          <article className="reading-article pdf-reflow-article" style={readingStyle}>
            <div className="chapter-head">
              <div className="eyebrow chapter-kicker">PDF PAGE {page}</div>
              <button
                className="source-link"
                type="button"
                disabled={ocrBusy}
                onClick={() => {
                  if (ocrText) setPreferOcr((value) => !value);
                  else {
                    setPreferOcr(true);
                    onRequestOCR();
                  }
                }}
              >
                {ocrBusy
                  ? `Recognizing page… ${ocrProgress}%`
                  : preferOcr && ocrText
                    ? "Use selectable PDF text"
                    : ocrText
                      ? "Use OCR text"
                      : "Recognize this page with OCR"}
              </button>
              <button className="source-link" type="button" onClick={onUseOriginal}>
                View original PDF page
              </button>
            </div>
            {reflowedText.map((paragraph, index) => (
              <p id={`pdf-reflow-${page}-${index}`} data-anchor translate="no" key={`${page}-${index}`}>
                {markedText(paragraph, annotations)}
              </p>
            ))}
          </article>
        ) : (
          <div className="pdf-reflow-empty" role="status">
            <p>This page has no selectable text. Keep viewing the original page or recognize its text locally.</p>
            <button className="button secondary" type="button" onClick={onRequestOCR} disabled={ocrBusy}>
              {ocrBusy ? `Recognizing page… ${ocrProgress}%` : "Recognize text on this page"}
            </button>
            <button className="source-link" type="button" onClick={onUseOriginal}>
              View original PDF page
            </button>
          </div>
        )
      ) : (
        <div className="pdf-page-canvas">
          <canvas ref={canvas} aria-label={`PDF page ${page}`} />
          <div ref={textLayer} className="textLayer" />
        </div>
      )}
      {pdf && !error && (
        <div className="pdf-turn-controls" aria-label="Page navigation">
          <button
            type="button"
            className="pdf-turn-button previous"
            aria-label="Previous page"
            title="Previous page (Left arrow)"
            disabled={!canTurnBack}
            onClick={() => onTurn(-1)}
          >
            <ChevronLeft size={24} />
          </button>
          <button
            type="button"
            className="pdf-turn-button next"
            aria-label="Next page"
            title="Next page (Right arrow)"
            disabled={!canTurnForward}
            onClick={() => onTurn(1)}
          >
            <ChevronRight size={24} />
          </button>
        </div>
      )}
    </div>
    </TranslateTree>
  );
}
