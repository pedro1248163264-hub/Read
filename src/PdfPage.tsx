import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Annotation } from "./content";
import { getDocument, TextLayer } from "./pdf-engine";

const highlightColors = ["ink-yellow", "ink-green", "ink-pink", "ink-blue", "ink-lavender"];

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
}) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const textTaskRef = useRef<TextLayer | null>(null);
  const lastWheelTurn = useRef(0);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState("");
  const [textReady, setTextReady] = useState(0);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!host.current?.parentElement) return;
    const element = host.current.parentElement;
    let timer = 0;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => setSize({ width: element.clientWidth, height: element.clientHeight }),
        90,
      );
    });
    observer.observe(element);
    setSize({ width: element.clientWidth, height: element.clientHeight });
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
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
    if (!pdf || !host.current || !canvas.current || !textLayer.current || !size.width) return;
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
        const outputScale = window.devicePixelRatio || 1;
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
  }, [pdf, page, fit, zoom, size]);

  useEffect(() => {
    const layer = textTaskRef.current;
    if (layer) paintHighlights(layer, annotations);
  }, [annotations, textReady]);

  return (
    <div
      ref={(node) => {
        host.current = node;
        articleRef.current = node;
      }}
      className={`pdf-site-page pdf-theme-${theme} ${customColors ? "pdf-custom-colors" : ""}`}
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
  );
}
