import type { PDFDocumentProxy } from "pdfjs-dist";

export type OcrWord = {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
};

export type OcrPage = {
  text: string;
  words: OcrWord[];
  width: number;
  height: number;
  language: "eng+por";
};

type TesseractWorker = {
  recognize: (
    image: HTMLCanvasElement,
    options?: Record<string, unknown>,
    output?: Record<string, boolean>,
  ) => Promise<{ data: { text: string; words?: OcrWord[] } }>;
  terminate: () => Promise<unknown>;
};

type TesseractApi = {
  createWorker: (
    languages: string,
    oem: number,
    options: Record<string, unknown>,
  ) => Promise<TesseractWorker>;
  OEM: { LSTM_ONLY: number };
};

declare global {
  interface Window {
    Tesseract?: TesseractApi;
  }
}

const version = "7.0.0";
let scriptPromise: Promise<TesseractApi> | undefined;
let workerPromise: Promise<TesseractWorker> | undefined;
let activeProgress: ((progress: number) => void) | undefined;

function localAsset(path: string) {
  return new URL(`${import.meta.env.BASE_URL}vendor/tesseract-${version}/${path}`, document.baseURI).href;
}

async function tesseract() {
  if (window.Tesseract) return window.Tesseract;
  if (!scriptPromise) {
    scriptPromise = new Promise<TesseractApi>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = localAsset("tesseract.min.js");
      script.async = true;
      script.onload = () => {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error("The OCR engine did not initialize."));
      };
      script.onerror = () => {
        script.remove();
        scriptPromise = undefined;
        reject(new Error("The OCR engine could not be loaded."));
      };
      document.head.append(script);
    });
  }
  return scriptPromise;
}

async function worker() {
  if (!workerPromise) {
    workerPromise = tesseract().then((api) =>
      api.createWorker("eng+por", api.OEM.LSTM_ONLY, {
        workerPath: localAsset("worker.min.js"),
        corePath: localAsset("core"),
        langPath: localAsset("lang/"),
        cacheMethod: "write",
        gzip: true,
        logger: (message: { progress?: number }) => {
          if (typeof message.progress === "number" && Number.isFinite(message.progress)) {
            activeProgress?.(Math.max(0, Math.min(100, Math.round(message.progress * 100))));
          }
        },
      }),
    ).catch((error) => {
      workerPromise = undefined;
      throw error;
    });
  }
  return workerPromise;
}

export async function recognizePdfPage(
  pdfDocument: PDFDocumentProxy,
  pageNumber: number,
  reportProgress: (progress: number) => void,
): Promise<OcrPage> {
  const page = await pdfDocument.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(3, Math.max(1, 2200 / Math.max(base.width, base.height)));
  const viewport = page.getViewport({ scale });
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("A canvas is required to recognize this PDF page.");

  try {
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    activeProgress = reportProgress;
    reportProgress(0);
    const engine = await worker();
    const result = await engine.recognize(
      canvas,
      {},
      { text: true, blocks: true, hocr: false, tsv: false, box: false, unlv: false, osd: false },
    );
    reportProgress(100);
    return {
      text: result.data.text.trim(),
      words: (result.data.words ?? []).map((word) => ({
        text: word.text,
        confidence: word.confidence,
        bbox: word.bbox,
      })),
      width: canvas.width,
      height: canvas.height,
      language: "eng+por",
    };
  } finally {
    activeProgress = undefined;
    canvas.width = 1;
    canvas.height = 1;
  }
}

export async function stopOCR() {
  const current = workerPromise;
  workerPromise = undefined;
  if (current) {
    try {
      await (await current).terminate();
    } catch {
      // The worker may already be terminating after an interrupted document load.
    }
  }
}
