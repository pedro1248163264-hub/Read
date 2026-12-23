import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Annotation } from "./content";
import { TranslateTree } from "./i18n";

export type EpubTocItem = { label: string; href: string; depth: number };
export type EpubSpineItem = { label: string; href: string };
export type EpubSearchHit = { chapter: number; href: string; cfi: string; excerpt: string };
export type EpubController = {
  next: () => void;
  prev: () => void;
  goTo: (target: string | number) => void;
  search: (query: string) => Promise<EpubSearchHit[]>;
};
export type EpubSelection = { text: string; cfi: string; x: number; y: number };

type EpubEventSource = {
  on: (event: string, callback: (...args: any[]) => void) => void;
  off?: (event: string, callback: (...args: any[]) => void) => void;
  next: () => Promise<unknown>;
  prev: () => Promise<unknown>;
  display: (target?: string | number) => Promise<unknown>;
  currentLocation: () => any;
  annotations: {
    highlight: (cfi: string, styles?: Record<string, string>, callback?: () => void) => void;
    remove: (cfi: string, type: string) => void;
  };
  themes: {
    default: (styles: Record<string, unknown>) => void;
    override?: (name: string, value: string, priority?: boolean) => void;
  };
  resize?: (width: number | string, height: number | string) => void;
  getContents?: () => any[];
  destroy: () => void;
};

type EpubSection = {
  index: number;
  href: string;
  linear?: boolean;
  find: (query: string) => Array<{ cfi: string; excerpt: string }> | Promise<Array<{ cfi: string; excerpt: string }>>;
};

type EpubBook = {
  ready: Promise<unknown>;
  metadata: { title?: string; creator?: string | string[] };
  loaded: { navigation: Promise<{ toc: Array<any> }> };
  navigation: { toc: Array<any> };
  spine: { spineItems: EpubSection[] };
  renderTo: (element: HTMLElement, options: Record<string, unknown>) => EpubEventSource;
  destroy: () => void;
};

declare global {
  interface Window {
    ePub?: (url: string, options?: Record<string, unknown>) => EpubBook;
    JSZip?: new () => unknown;
  }
}

function localAsset(path: string) {
  return new URL(`${import.meta.env.BASE_URL}vendor/${path}`, document.baseURI).href;
}

let libraryPromise: Promise<(url: string, options?: Record<string, unknown>) => EpubBook> | undefined;
let zipPromise: Promise<void> | undefined;
function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error("A reader library could not be loaded."));
    };
    document.head.append(script);
  });
}
function loadLibrary() {
  if (window.ePub && window.JSZip) return Promise.resolve(window.ePub);
  if (!zipPromise) {
    zipPromise = window.JSZip
      ? Promise.resolve()
      : loadScript(localAsset("jszip-3.10.1/jszip.min.js"));
    zipPromise.catch(() => { zipPromise = undefined; });
  }
  if (!libraryPromise) {
    libraryPromise = zipPromise.then(async () => {
      if (!window.JSZip) throw new Error("The EPUB archive library did not initialize.");
      if (!window.ePub) await loadScript(localAsset("epubjs-0.3.93/epub.min.js"));
      if (!window.ePub) throw new Error("The EPUB reader did not initialize.");
      return window.ePub;
    }).catch((error) => {
      libraryPromise = undefined;
      zipPromise = undefined;
      throw error;
    });
  }
  return libraryPromise;
}

function flattenToc(items: Array<any>, depth = 0): EpubTocItem[] {
  return items.flatMap((item) => [
    { label: String(item.label ?? "Section"), href: String(item.href ?? ""), depth },
    ...flattenToc(item.subitems ?? [], depth + 1),
  ]);
}

function applyTypography(
  rendition: EpubEventSource,
  style: CSSProperties,
  showImages: boolean,
  showFootnotes: boolean,
) {
  const custom = style as Record<string, unknown>;
  rendition.themes.default({
    body: {
      "font-family": custom["--r-font"],
      "font-size": custom["--r-size"],
      "line-height": custom["--r-line"],
      "letter-spacing": custom["--r-letter"],
      color: custom["--r-text"],
      background: custom["--r-background"],
      "box-shadow": custom["--r-page-shadow"],
      "border-radius": "4px",
      "max-width": custom["--r-width"],
      "text-align": custom["--r-align"],
      margin: "0 auto",
      padding: "2.5em 1.8em",
    },
    "p, li, blockquote": {
      "margin-bottom": style["--r-space"],
      color: custom["--r-text"],
      "font-size": "1em",
      "line-height": "inherit",
    },
    "h1, h2, h3, h4, h5, h6": { color: custom["--r-text"] },
    p: { "text-indent": custom["--r-indent"] },
    "a": { color: "inherit" },
    "::selection": { background: "#e9d9a9" },
    "img": { display: showImages ? "initial" : "none" },
    "aside[epub\\:type~='footnote'], [role='doc-footnote']": {
      display: showFootnotes ? "initial" : "none",
    },
  });
  // Overrides são aplicados na hora (e com !important) nas páginas já abertas,
  // então mudar o tamanho/fonte/espaçamento reflete imediatamente.
  const override = (name: string, value: unknown) => {
    if (value === undefined || value === null || value === "") return;
    try {
      rendition.themes.override?.(name, String(value), true);
    } catch {
      /* ignore */
    }
  };
  override("font-size", custom["--r-size"]);
  override("line-height", custom["--r-line"]);
  override("font-family", custom["--r-font"]);
  override("letter-spacing", custom["--r-letter"]);
}

export default function EpubReader({
  url,
  initialCfi,
  targetCfi,
  mode,
  readingStyle,
  language,
  showImages,
  showFootnotes,
  theme,
  annotations,
  onController,
  onToc,
  onSpine,
  onProgress,
  onSelection,
  onMetadata,
  onReady,
}: {
  url: string;
  initialCfi?: string;
  targetCfi?: string;
  mode: "Paginated" | "Continuous";
  readingStyle: CSSProperties;
  language: string;
  showImages: boolean;
  showFootnotes: boolean;
  theme: string;
  annotations: Annotation[];
  onController: (controller: EpubController | null) => void;
  onToc: (items: EpubTocItem[]) => void;
  onSpine: (items: EpubSpineItem[]) => void;
  onProgress: (cfi: string, progress: number, section: number) => void;
  onSelection: (selection: EpubSelection | null) => void;
  onMetadata: (title: string, author: string) => void;
  onReady: (ready: boolean) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const bookRef = useRef<EpubBook | null>(null);
  const renditionRef = useRef<EpubEventSource | null>(null);
  const appliedAnnotations = useRef(new Map<string, string>());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fraction, setFraction] = useState(0);
  const [pageText, setPageText] = useState("");
  const [readyVersion, setReadyVersion] = useState(0);
  const callbacks = useRef({ onProgress, onSelection });
  callbacks.current = { onProgress, onSelection };

  useEffect(() => {
    let cancelled = false;
    let book: EpubBook | null = null;
    let rendition: EpubEventSource | null = null;
    let relocate: ((location: any) => void) | undefined;
    let selected: ((cfi: string, contents: any) => void) | undefined;
    setLoading(true);
    setError("");
    onToc([]);
    onSpine([]);
    onReady(false);

    const open = async () => {
      const factory = await loadLibrary();
      if (cancelled || !root.current) return;
      book = factory(url, { openAs: "epub" });
      bookRef.current = book;
      await book.ready;
      if (cancelled) return;
      const navigation = await book.loaded.navigation;
      const toc = flattenToc(navigation.toc ?? []);
      const sections = book.spine.spineItems;
      onToc(toc);
      onSpine(sections.map((section, index) => {
        const entry = toc.find((item) => item.href.split("#")[0] === section.href.split("#")[0]);
        return { label: entry?.label || `Chapter ${index + 1}`, href: section.href };
      }));
      const creator = Array.isArray(book.metadata.creator)
        ? book.metadata.creator.join(", ")
        : book.metadata.creator ?? "";
      onMetadata(book.metadata.title ?? "", creator);
      rendition = book.renderTo(root.current, {
        width: "100%",
        height: "100%",
        flow: mode === "Paginated" ? "paginated" : "scrolled-doc",
        spread: "none",
        allowScriptedContent: false,
      });
      renditionRef.current = rendition;
      applyTypography(rendition, readingStyle, showImages, showFootnotes);
      relocate = (location: any) => {
        const start = location?.start;
        if (!start?.cfi) return;
        const index = Number(start.index ?? 0);
        const displayed = start.displayed;
        const sectionProgress = displayed?.total
          ? Math.max(0, Math.min(1, displayed.page / displayed.total))
          : 0;
        const progress = Math.round(100 * (index + sectionProgress) / Math.max(1, sections.length));
        setFraction(progress);
        setPageText(displayed?.total ? `Page ${displayed.page} of ${displayed.total}` : `Chapter ${index + 1}`);
        callbacks.current.onProgress(start.cfi, progress, index);
      };
      selected = (cfi: string, contents: any) => {
        const selection = contents?.window?.getSelection?.();
        const text = selection?.toString?.().trim();
        const iframe = root.current?.querySelector("iframe");
        const iframeRect = iframe?.getBoundingClientRect();
        const rect = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null;
        if (!text || !iframeRect || !rect) {
          callbacks.current.onSelection(null);
          return;
        }
        callbacks.current.onSelection({
          text,
          cfi,
          x: Math.max(156, Math.min(innerWidth - 156, iframeRect.left + rect.left + rect.width / 2)),
          y: iframeRect.top + rect.top < 95
            ? iframeRect.top + rect.bottom + 54
            : iframeRect.top + rect.top - 9,
        });
      };
      rendition.on("relocated", relocate);
      rendition.on("selected", selected);
      await rendition.display(targetCfi || initialCfi || undefined);
      if (cancelled) return;
      setReadyVersion((value) => value + 1);
      setLoading(false);
      onReady(true);
    };

    void open().catch((reason) => {
      if (!cancelled) {
        setLoading(false);
        setError(reason instanceof Error ? reason.message : "This EPUB could not be opened.");
      }
    });

    return () => {
      cancelled = true;
      if (rendition && relocate) rendition.off?.("relocated", relocate);
      if (rendition && selected) rendition.off?.("selected", selected);
      rendition?.destroy();
      book?.destroy();
      if (renditionRef.current === rendition) renditionRef.current = null;
      if (bookRef.current === book) bookRef.current = null;
      onController(null);
      onReady(false);
    };
  }, [url, mode]);

  const typographyKey = JSON.stringify(readingStyle);
  useEffect(() => {
    const rendition = renditionRef.current;
    if (rendition) applyTypography(rendition, readingStyle, showImages, showFootnotes);
  }, [typographyKey, showImages, showFootnotes, readyVersion]);

  // O epub.js só ouve o resize da janela. Ao entrar/sair do modo imersivo (tela cheia)
  // o container muda de tamanho sem que o livro saiba, e a página some. Aqui observamos
  // o container e avisamos o epub.js.
  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let timer = 0;
    let last = "";
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const rendition = renditionRef.current;
        const width = el.clientWidth;
        const height = el.clientHeight;
        if (!rendition || !width || !height) return;
        const key = `${width}x${height}`;
        if (key === last) return;
        last = key;
        let cfi: string | undefined;
        try {
          cfi = rendition.currentLocation()?.start?.cfi;
        } catch {
          cfi = undefined;
        }
        try {
          rendition.resize?.(width, height);
        } catch {
          /* ignore */
        }
        if (cfi) void rendition.display(cfi).catch(() => {});
      }, 120);
    });
    observer.observe(el);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [url, mode, loading]);

  useEffect(() => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    for (const cfi of appliedAnnotations.current.values()) {
      rendition.annotations.remove(cfi, "highlight");
    }
    appliedAnnotations.current.clear();
    for (const annotation of annotations) {
      if (annotation.kind !== "highlight" || !annotation.cfi) continue;
      rendition.annotations.highlight(annotation.cfi, {
        fill: {
          yellow: "#e9d9a9",
          green: "#b9d7bd",
          pink: "#e8bec7",
          blue: "#bdd6e5",
          lavender: "#d3c7e7",
        }[annotation.color] ?? "#e9d9a9",
        "fill-opacity": "0.55",
      });
      appliedAnnotations.current.set(annotation.id, annotation.cfi);
    }
  }, [annotations, readyVersion]);

  useEffect(() => {
    if (targetCfi) void renditionRef.current?.display(targetCfi);
  }, [targetCfi]);

  useEffect(() => {
    onController({
      next: () => void renditionRef.current?.next(),
      prev: () => void renditionRef.current?.prev(),
      goTo: (target) => void renditionRef.current?.display(target),
      search: async (query) => {
        const book = bookRef.current;
        if (!book || !query.trim()) return [];
        const sections = book.spine.spineItems;
        const matches = await Promise.all(
          sections.map(async (section, chapter) => {
            const found = await Promise.resolve(section.find(query.trim())).catch(() => []);
            return found.map((item) => ({ chapter, href: section.href, cfi: item.cfi, excerpt: item.excerpt }));
          }),
        );
        return matches.flat();
      },
    });
    return () => onController(null);
  }, [onController, url]);

  return (
    <TranslateTree language={language}>
    <div className={`epub-reader epub-${theme}`}>
      {loading && <div className="pdf-loading" role="status">Opening EPUB…</div>}
      {error ? (
        <div className="pdf-error" role="alert">{error}</div>
      ) : (
        <div ref={root} className="epub-book" aria-label="EPUB page" />
      )}
      {!loading && !error && (
        <div className="epub-page-status" aria-live="polite">
          <span>{pageText}</span>
          <span>{fraction}%</span>
        </div>
      )}
    </div>
    </TranslateTree>
  );
}
