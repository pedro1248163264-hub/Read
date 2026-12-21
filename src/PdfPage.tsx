import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { getDocument, TextLayer } from "./pdf-engine";

export default function PdfPage({
  url,
  page,
  fit,
  zoom,
  theme,
  onPageCount,
  articleRef,
  onSelect,
}: {
  url: string;
  page: number;
  fit: string;
  zoom: number;
  theme: string;
  onPageCount: (count: number) => void;
  articleRef: RefObject<HTMLElement | null>;
  onSelect: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState("");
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
        if (!cancelled) setError("");
      } catch {
        if (!cancelled) setError("This PDF could not be rendered.");
      }
    };
    void draw();
    return () => {
      cancelled = true;
      renderTask?.cancel();
      textTask?.cancel();
    };
  }, [pdf, page, fit, zoom, size]);

  return (
    <div
      ref={(node) => {
        host.current = node;
        articleRef.current = node;
      }}
      className={`pdf-site-page pdf-theme-${theme}`}
      onMouseUp={onSelect}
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
    </div>
  );
}
