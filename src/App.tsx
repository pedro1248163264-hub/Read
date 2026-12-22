import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ChangeEvent, ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Columns2,
  Ellipsis,
  Files,
  FileText,
  Folder,
  Highlighter,
  House,
  LayoutGrid,
  LibraryBig,
  List,
  ListTree,
  Maximize,
  Minus,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings2,
  Upload,
  X,
} from "lucide-react";
import { fontOptions } from "./content";
import type { Annotation, Doc } from "./content";
import { saved, save, putFile, removeFile, removeOcrForDocument, putOcr, getOcr } from "./store";
import { Brand, Cover, Empty, FormattedNote, IconButton, Modal, Progress } from "./ui";
import { TranslateTree } from "./i18n";
const PdfPage = lazy(() => import("./PdfPage"));
const EpubReader = lazy(() => import("./EpubReader"));
import type { EpubController, EpubSearchHit, EpubSelection, EpubSpineItem, EpubTocItem } from "./EpubReader";
import type { OcrPage } from "./ocr";

const nav = [
  ["Home", House],
  ["Library", LibraryBig],
  ["Collections", Folder],
  ["Highlights", Highlighter],
  ["Notes", NotebookPen],
  ["Reading History", Clock3],
] as const;
const colors = ["yellow", "green", "pink", "blue", "lavender"];
const fonts: Record<string, string> = {
  Georgia: "Georgia, serif",
  "System Serif": "ui-serif, Georgia, serif",
  "System Sans": "system-ui, sans-serif",
  OpenDyslexic: 'OpenDyslexic, system-ui, sans-serif',
};
const defaults = {
  theme: "light",
  font: "Georgia",
  size: 18,
  line: 1.78,
  spacing: 1.45,
  width: 680,
  letter: 0,
  margin: 64,
  alignment: "left",
  indent: false,
  images: true,
  footnotes: true,
  progress: true,
  auto: false,
  mode: "Paginated",
  focus: "None",
  dim: false,
  large: false,
  contrast: false,
  reduced: false,
  customColors: false,
  customBackground: "#fbfaf6",
  customText: "#282824",
  pageShadow: true,
  pdfView: "Page layout",
  zoom: 100,
  fit: "Fit width",
  view: "Grid",
  startup: "Last document",
  language: "Português",
};
const readingPresets = [
  {
    id: "compact",
    label: "Compact",
    description: "More text per page",
    values: { size: 16, line: 1.5, spacing: 0.8, width: 820, letter: 0 },
  },
  {
    id: "balanced",
    label: "Balanced",
    description: "Balanced for long reading",
    values: { size: 18, line: 1.78, spacing: 1.45, width: 680, letter: 0 },
  },
  {
    id: "spacious",
    label: "Spacious",
    description: "More room between lines and paragraphs",
    values: { size: 18, line: 2, spacing: 1.8, width: 650, letter: 0.2 },
  },
  {
    id: "large-print",
    label: "Large print",
    description: "Larger letters, shorter lines",
    values: { size: 24, line: 1.7, spacing: 1.5, width: 600, letter: 0.1 },
  },
] as const;
const pageColorPresets = [
  {
    id: "paper",
    label: "Soft paper",
    description: "Quiet, neutral page",
    background: "#f6f3eb",
    text: "#292821",
    shadow: true,
  },
  {
    id: "ivory",
    label: "Warm ivory",
    description: "Gentle cream tone",
    background: "#f1e5cf",
    text: "#35291f",
    shadow: true,
  },
  {
    id: "peach",
    label: "Soft peach",
    description: "Warm peach tone",
    background: "#f6e3d8",
    text: "#39251f",
    shadow: true,
  },
  {
    id: "mist",
    label: "Cool mist",
    description: "Cool neutral page",
    background: "#e9ecef",
    text: "#292e33",
    shadow: true,
  },
  {
    id: "graphite",
    label: "Graphite",
    description: "Dark page, soft text",
    background: "#252724",
    text: "#e8e5dc",
    shadow: false,
  },
] as const;
type Prefs = typeof defaults;
type Sel = { text: string; anchor: string; offset?: number; cfi?: string; x: number; y: number };
type Position = { chapter: number; page: number; scroll: number; cfi?: string; progress?: number };
type EpubSection = { label: string; href: string };
const ocrCacheKey = (id: string, page: number) => `${id}:page:${page}:ocr-por-eng-v1`;

class PdfLoadBoundary extends Component<{ children: ReactNode; language: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <TranslateTree language={this.props.language}>
          <div className="pdf-error" role="alert">
            The reader could not be loaded. Return to the library and try opening the document again.
          </div>
        </TranslateTree>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [documents, setDocuments] = useState<Doc[]>(() =>
    (saved.documents ?? []).map((item: Doc) => ({
      ...item,
      author: item.author === "Local document" ? "" : item.author ?? "",
      collection: item.collection === "Books to Read" && saved.pref?.language !== "English"
        ? "Livros para ler"
        : item.collection ?? "",
    })),
  );
  const [screen, setScreen] = useState<string>(() => {
    const startup = saved.pref?.startup;
    if (startup === "Last document") {
      return saved.docId && saved.documents?.some((item: Doc) => item.id === saved.docId)
        ? "Reader"
        : "Home";
    }
    return ["Home", "Library", "Collections", "Highlights", "Notes", "Reading History", "Settings"].includes(
      startup,
    )
      ? startup
      : "Home";
  });
  const [docId, setDocId] = useState<string>(saved.docId ?? "");
  const [chapter, setChapter] = useState<number>(saved.chapter ?? 0);
  const pdfPositionRef = useRef({ docId, chapter });
  pdfPositionRef.current = { docId, chapter };
  const [page, setPage] = useState<number>(saved.page ?? 0);
  const [positions, setPositions] = useState<Record<string, Position>>(saved.positions ?? {});
  const [pref, setPref] = useState<Prefs>(() => ({
    ...defaults,
    ...saved.pref,
    font: ["Georgia", "System Serif", "System Sans", "OpenDyslexic"].includes(saved.pref?.font)
      ? saved.pref.font
      : defaults.font,
    language: ["English", "Português"].includes(saved.pref?.language)
      ? saved.pref.language
      : defaults.language,
  }));
  const [rail, setRail] = useState(false);
  const [guide, setGuide] = useState<"contents" | "annotations" | null>("contents");
  const [guideTab, setGuideTab] = useState("All");
  const [chapterQuery, setChapterQuery] = useState("");
  const [appearance, setAppearance] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [awake, setAwake] = useState(false);
  const [ruler, setRuler] = useState(400);
  const [focusId, setFocusId] = useState("p0");
  const [sel, setSel] = useState<Sel | null>(null);
  const [search, setSearch] = useState<null | "global" | "document">(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [historyFilter, setHistoryFilter] = useState("All dates");
  const [collection, setCollection] = useState("");
  const [filter, setFilter] = useState("All documents");
  const [sort, setSort] = useState("Recently opened");
  const [libraryQuery, setLibraryQuery] = useState("");
  const [noteQuery, setNoteQuery] = useState("");
  const [noteGroup, setNoteGroup] = useState("Recent");
  const [noteFilter, setNoteFilter] = useState("");
  const [annotations, setAnnotations] = useState<Annotation[]>(saved.annotations ?? []);
  const [draft, setDraft] = useState<Annotation | null>(null);
  const [menu, setMenu] = useState("");
  const [docDialog, setDocDialog] = useState<{ action: string; id: string } | null>(null);
  const [dialogValue, setDialogValue] = useState("");
  const [toast, setToast] = useState("");
  const [pdfPageCount, setPdfPageCount] = useState(1);
  const [pdfTextIndex, setPdfTextIndex] = useState<{ docId: string; pages: string[] } | null>(null);
  const [pdfScannedPages, setPdfScannedPages] = useState<{ docId: string; pages: number[] } | null>(null);
  const [indexingPdf, setIndexingPdf] = useState(false);
  const [ocrPages, setOcrPages] = useState<Record<number, OcrPage>>({});
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [epubToc, setEpubToc] = useState<EpubTocItem[]>([]);
  const [epubSpine, setEpubSpine] = useState<EpubSection[]>([]);
  const [epubTargetCfi, setEpubTargetCfi] = useState("");
  const [epubSearchHits, setEpubSearchHits] = useState<EpubSearchHit[]>([]);
  const [epubReady, setEpubReady] = useState(false);
  const reader = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);
  const epubControls = useRef<EpubController | null>(null);
  const epubLocation = useRef<{ cfi: string; progress: number; chapter: number } | null>(null);
  const cancelOcr = useRef(false);
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const pending = useRef<{ anchor?: string; cfi?: string; scroll?: number } | null>(
    { scroll: saved.scroll ?? 0 },
  );
  const prev = useRef<{ doc: string; chapter: number; page: number; scroll: number; cfi?: string; progress?: number } | null>(null);
  const idle = useRef<number>(0);
  const feedback = useRef<number>(0);
  const doc = documents.find((d) => d.id === docId) ?? documents[0];
  const allCollections = [...new Set(documents.map((item) => item.collection).filter(Boolean))];
  const pdf = doc?.format === "PDF";
  const epub = doc?.format === "EPUB";
  const fixedPDF = !!doc && pdf && !!doc.url;
  const fixedEPUB = !!doc && epub && !!doc.url;
  const missingBookFile = !!doc && ["PDF", "EPUB"].includes(doc.format) && !doc.url;
  const chapterList = !doc
    ? []
    : pdf
      ? Array.from({ length: pdfPageCount }, (_, i) => `Page ${i + 1}`)
      : epub
        ? epubSpine.map((section) => section.label)
        : [doc.title];
  const tocEntries = epub && epubToc.length
    ? epubToc.map((item) => ({
        ...item,
        index: epubSpine.findIndex((section) => section.href.split("#")[0] === item.href.split("#")[0]),
      }))
    : chapterList.map((label, index) => ({ label, href: "", depth: 0, index }));
  const currentChapter = chapterList[chapter] ?? chapterList[0] ?? "";
  const paged = epub && pref.mode === "Paginated";
  const readerVisible = screen === "Reader" && !!doc;
  const showTools = (!immersive && !pref.auto) || awake;
  const activeAnnotations = useMemo(
    () => annotations.filter((a) => a.doc === doc?.id),
    [annotations, doc?.id],
  );
  const pdfHighlights = useMemo(
    () => activeAnnotations.filter((a) => a.chapter === chapter && a.kind === "highlight"),
    [activeAnnotations, chapter],
  );
  const bookmarked = activeAnnotations.some((a) => a.chapter === chapter && a.kind === "bookmark");
  const currentPdfOcr = ocrPages[chapter + 1];
  const set = <K extends keyof Prefs>(key: K, value: Prefs[K]) =>
    setPref((p) => ({ ...p, [key]: value }));
  const onPdfPageCount = useCallback((count: number) => {
    setPdfPageCount(count);
    setChapter((current) => Math.min(current, count - 1));
    const current = pdfPositionRef.current;
    setDocuments((items) => items.map((item) => item.id === current.docId && item.format === "PDF"
      ? { ...item, progress: Math.round((Math.min(current.chapter, count - 1) + 1) / count * 100), lastReadAt: new Date().toISOString() }
      : item));
  }, []);
  const onEpubToc = useCallback((items: EpubTocItem[]) => setEpubToc(items), []);
  const onEpubSpine = useCallback(
    (items: EpubSpineItem[]) => setEpubSpine(items),
    [],
  );
  const onEpubController = useCallback((controller: EpubController | null) => {
    epubControls.current = controller;
  }, []);
  const onEpubMetadata = useCallback((title: string, author: string) => {
    if (!title && !author) return;
    setDocuments((items) => items.map((item) => item.id === docId && item.format === "EPUB"
      ? { ...item, title: title || item.title, author: author || item.author }
      : item));
  }, [docId]);
  const onEpubReady = useCallback((ready: boolean) => setEpubReady(ready), []);
  useEffect(() => {
    const portuguese = pref.language === "Português";
    document.documentElement.lang = portuguese ? "pt-BR" : "en";
    document.title = portuguese ? "Margem — Seu espaço de leitura" : "Margem — Your reading room";
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = portuguese
      ? "Um espaço tranquilo para ler livros e documentos no computador."
      : "A quiet, comfortable place to read books and documents on your computer.";
  }, [pref.language]);
  const onEpubProgress = useCallback((cfi: string, progress: number, section: number) => {
    const next = { cfi, progress, chapter: section };
    epubLocation.current = next;
    setChapter(section);
    setPositions((positions) => ({
      ...positions,
      [docId]: { chapter: section, page: 0, scroll: 0, cfi, progress },
    }));
    setDocuments((items) =>
      items.map((item) =>
        item.id === docId
          ? { ...item, progress: Math.max(0, Math.min(100, progress)), lastReadAt: new Date().toISOString() }
          : item,
      ),
    );
  }, [docId]);
  const onEpubSelection = useCallback((selection: EpubSelection | null) => {
    setSel(selection ? { ...selection, anchor: "", cfi: selection.cfi } : null);
  }, []);
  const notify = (message: string) => {
    setToast(message);
    window.clearTimeout(feedback.current);
    feedback.current = window.setTimeout(() => setToast(""), 3000);
  };
  const remember = () => {
    if (!readerVisible || !doc) return;
    const scroll = reader.current?.scrollTop ?? 0;
    const position = epubLocation.current?.cfi
      ? { chapter, page, scroll, ...epubLocation.current }
      : { chapter, page, scroll };
    setPositions((p) => ({ ...p, [doc.id]: position }));
    prev.current = { doc: doc.id, ...position };
  };
  function leaveFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }
  function navigate(next: string) {
    remember();
    leaveFullscreen();
    if (next !== "Reader" && ocrBusy) cancelOcrWork();
    if (next === "Reader" && !doc) {
      setScreen("Library");
      return;
    }
    setScreen(next);
    if (next === "Collections") setCollection("");
    setMenu("");
    setAppearance(false);
    setImmersive(false);
    setSel(null);
    if (next === "Library") {
      setCollection("");
      setFilter("All documents");
    }
  }
  function openDoc(id: string, target?: number, anchor?: string, restore?: Position) {
    remember();
    leaveFullscreen();
    if (docId !== id && ocrBusy) cancelOcrWork();
    const currentPosition =
      readerVisible && doc?.id === id
        ? {
            chapter,
            page,
            scroll: reader.current?.scrollTop ?? positions[id]?.scroll ?? 0,
            ...(epubLocation.current?.cfi ? epubLocation.current : {}),
          }
        : positions[id];
    const savedPos = restore ?? currentPosition;
    const nextChapter = target ?? savedPos?.chapter ?? 0;
    const nextPage =
      target === undefined
        ? (savedPos?.page ?? 0)
        : anchor === "p2" || anchor === "p3" || anchor === "growth"
          ? 1
          : anchor === "p4"
            ? 2
            : 0;
    pending.current = { anchor, cfi: savedPos?.cfi, scroll: target === undefined ? (savedPos?.scroll ?? 0) : 0 };
    if (documents.find((item) => item.id === id)?.format === "EPUB") {
      setEpubTargetCfi(anchor ?? (target === undefined ? savedPos?.cfi ?? "" : ""));
      epubLocation.current = savedPos?.cfi
        ? { cfi: savedPos.cfi, progress: savedPos.progress ?? 0, chapter: savedPos.chapter }
        : null;
    } else {
      setEpubTargetCfi("");
      epubLocation.current = null;
    }
    setDocId(id);
    if (documents.find((item) => item.id === id)?.format === "PDF") setPdfPageCount(1);
    setChapter(nextChapter);
    setPage(nextPage);
    setScreen("Reader");
    // Keep navigation controls visible while the document loads or reports an error.
    setImmersive(false);
    setAwake(false);
    setGuide(null);
    setSearch(null);
    setMenu("");
    setSel(null);
    setChapterQuery("");
    setDocuments((ds) =>
      ds.map((d) => (d.id === id ? { ...d, date: new Date().toISOString(), lastReadAt: new Date().toISOString() } : d)),
    );
    if (readerVisible && doc && id === doc.id && chapter === nextChapter && (!paged || page === nextPage))
      requestAnimationFrame(restorePosition);
  }
  function restorePosition() {
    if (!pending.current || !reader.current) return;
    const next = pending.current;
    pending.current = null;
    const el = next.anchor ? document.getElementById(next.anchor) : null;
    if (el) el.scrollIntoView({ block: "center" });
    else reader.current.scrollTop = next.scroll ?? 0;
  }
  useEffect(() => {
    restorePosition();
  }, [screen, docId, chapter, page]);
  const persist = () => {
    const scroll = reader.current?.scrollTop ?? positions[docId]?.scroll ?? 0;
    const readingPosition = epubLocation.current?.cfi
      ? { chapter, page, scroll, ...epubLocation.current }
      : { chapter, page, scroll };
    const all = docId ? { ...positions, [docId]: readingPosition } : positions;
    save({ documents, annotations, pref, positions: all, docId, chapter, page, scroll });
  };
  const persistRef = useRef(persist);
  persistRef.current = persist;
  useEffect(() => {
    const timer = window.setInterval(() => persistRef.current(), 2000);
    const onPageHide = () => persistRef.current();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(persist, 220);
    return () => window.clearTimeout(timer);
  }, [documents, annotations, pref, positions, docId, chapter, page]);
  function jump(next: number, nextPage = 0, anchor?: string) {
    if (!doc || next < 0 || next >= chapterList.length) return;
    remember();
    if (epub) {
      const destination = anchor ?? epubSpine[next]?.href;
      if (destination) setEpubTargetCfi(destination);
      setChapter(next);
      setPage(0);
      setSel(null);
      return;
    }
    pending.current = { anchor, scroll: 0 };
    setChapter(next);
    setPage(nextPage);
    setSel(null);
    if (chapter === next && page === nextPage) requestAnimationFrame(restorePosition);
    const value = Math.round(((next + 1) / chapterList.length) * 100);
    setDocuments((ds) =>
      ds.map((d) =>
        d.id === doc.id ? { ...d, progress: value, date: new Date().toISOString(), lastReadAt: new Date().toISOString() } : d,
      ),
    );
  }
  function turn(delta: number) {
    if (epub) {
      if (delta > 0) epubControls.current?.next();
      else epubControls.current?.prev();
      return;
    }
    if (pdf) jump(chapter + delta);
  }
  function openSearch(scope: "global" | "document", value = "") {
    setQuery(value);
    setSearch(scope);
    setMenu("");
    setSel(null);
  }
  useEffect(() => {
    if (search === "document" && epub) return;
    if (!search || !query.trim()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const t = setTimeout(() => setLoading(false), 150);
    return () => clearTimeout(t);
  }, [query, search]);
  useEffect(() => {
    if (search !== "document" || !pdf || !doc?.url || pdfTextIndex?.docId === doc.id) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;
    setIndexingPdf(true);
    const indexPDF = async () => {
      const { getDocument } = await import("./pdf-engine");
      if (cancelled) return;
      const task = getDocument(doc.url!);
      destroy = () => void task.destroy().catch(() => {});
      const source = await task.promise;
      const pages: string[] = [];
      const scanned: number[] = [];
      for (let number = 1; number <= source.numPages; number++) {
        if (cancelled) return;
        const content = await (await source.getPage(number)).getTextContent();
        const pageText = content.items.map((item) => ("str" in item ? item.str : "")).join(" ").trim();
        pages.push(pageText);
        if (pageText.replace(/\s/g, "").length < 32) scanned.push(number);
      }
      if (!cancelled) {
        const cachedResults = await Promise.all(scanned.map(async (page) => {
          try {
            return [page, await getOcr<OcrPage>(ocrCacheKey(doc.id, page))] as const;
          } catch {
            return [page, undefined] as const;
          }
        }));
        if (cancelled) return;
        const cachedPages: Record<number, OcrPage> = {};
        for (const [page, result] of cachedResults) {
          if (!result) continue;
          if (page === pdfPositionRef.current.chapter + 1 && pdfPositionRef.current.docId === doc.id) {
            cachedPages[page] = result;
          }
          pages[page - 1] = result.text;
        }
        setOcrPages(cachedPages);
        setPdfTextIndex({ docId: doc.id, pages });
        setPdfScannedPages({ docId: doc.id, pages: scanned });
      }
    };
    void indexPDF()
      .catch(() => {
        if (!cancelled) setPdfTextIndex({ docId: doc.id, pages: [] });
      })
      .finally(() => {
        if (!cancelled) setIndexingPdf(false);
      });
    return () => {
      cancelled = true;
      destroy?.();
      setIndexingPdf(false);
    };
  }, [search, pdf, doc?.id, doc?.url, pdfTextIndex?.docId]);
  useEffect(() => {
    if (!pdf || !doc?.url) return;
    const targetDocId = doc.id;
    const pageNumber = chapter + 1;
    let cancelled = false;
    setOcrPages({});
    void getOcr<OcrPage>(ocrCacheKey(targetDocId, pageNumber)).then((result) => {
      if (
        result &&
        !cancelled &&
        pdfPositionRef.current.docId === targetDocId &&
        pdfPositionRef.current.chapter + 1 === pageNumber
      ) {
        setOcrPages({ [pageNumber]: result });
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [pdf, doc?.id, doc?.url, chapter]);
  useEffect(() => {
    if (search !== "document" || !epub || !epubReady || !query.trim()) {
      setEpubSearchHits([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void epubControls.current?.search(query).then((results) => {
        if (!cancelled) setEpubSearchHits(results);
      }).catch(() => {
        if (!cancelled) setEpubSearchHits([]);
      }).finally(() => {
        if (!cancelled) setLoading(false);
      });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, epub, epubReady, query]);

  async function getOCRForPage(
    docIdForOcr: string,
    pdfDocument: import("pdfjs-dist").PDFDocumentProxy,
    pageNumber: number,
    onProgress = setOcrProgress,
  ) {
    const key = ocrCacheKey(docIdForOcr, pageNumber);
    const cached = await getOcr<OcrPage>(key);
    if (cached) return cached;
    const { recognizePdfPage } = await import("./ocr");
    const recognized = await recognizePdfPage(pdfDocument, pageNumber, onProgress);
    await putOcr(key, recognized);
    return recognized;
  }

  async function runOCRPage(pageNumber: number) {
    if (!doc?.url || !pdf || ocrBusy) return;
    const targetDocId = doc.id;
    const targetUrl = doc.url;
    cancelOcr.current = false;
    setOcrBusy(true);
    setOcrProgress(0);
    try {
      const { getDocument } = await import("./pdf-engine");
      const task = getDocument(targetUrl);
      try {
        const pdfDocument = await task.promise;
        const result = await getOCRForPage(targetDocId, pdfDocument, pageNumber);
        if (!cancelOcr.current && pdfPositionRef.current.docId === targetDocId) {
          if (pdfPositionRef.current.chapter + 1 === pageNumber) {
            setOcrPages({ [pageNumber]: result });
          }
          setPdfTextIndex((current) => {
            if (current?.docId !== targetDocId) return current;
            const pages = [...current.pages];
            pages[pageNumber - 1] = result.text;
            return { docId: targetDocId, pages };
          });
        }
      } finally {
        void task.destroy().catch(() => {});
      }
    } catch (error) {
      if (!cancelOcr.current) notify(error instanceof Error ? error.message : "OCR could not read this page.");
    } finally {
      setOcrBusy(false);
      setOcrProgress(0);
    }
  }

  async function runOCRSearch() {
    if (!doc?.url || pdfScannedPages?.docId !== doc.id || ocrBusy) return;
    const targetDocId = doc.id;
    const targetUrl = doc.url;
    const scannedPages = [...pdfScannedPages.pages];
    cancelOcr.current = false;
    setOcrBusy(true);
    setOcrProgress(0);
    try {
      const { getDocument } = await import("./pdf-engine");
      const task = getDocument(targetUrl);
      try {
        const pdfDocument = await task.promise;
        const pages = [...(pdfTextIndex?.docId === targetDocId ? pdfTextIndex.pages : [])];
        const todo = scannedPages;
        for (let index = 0; index < todo.length; index++) {
          if (cancelOcr.current || pdfPositionRef.current.docId !== targetDocId) break;
          const pageNumber = todo[index];
          const result = await getOCRForPage(
            targetDocId,
            pdfDocument,
            pageNumber,
            (progress) => setOcrProgress(Math.round(((index + progress / 100) / Math.max(1, todo.length)) * 100)),
          );
          pages[pageNumber - 1] = result.text;
          if (pageNumber === pdfPositionRef.current.chapter + 1) {
            setOcrPages({ [pageNumber]: result });
          }
          if (pdfPositionRef.current.docId === targetDocId) setPdfTextIndex({ docId: targetDocId, pages: [...pages] });
          setOcrProgress(Math.round(((index + 1) / Math.max(1, todo.length)) * 100));
        }
      } finally {
        void task.destroy().catch(() => {});
      }
    } catch (error) {
      if (!cancelOcr.current) notify(error instanceof Error ? error.message : "OCR could not index this PDF.");
    } finally {
      setOcrBusy(false);
      setOcrProgress(0);
    }
  }
  function cancelOcrWork() {
    cancelOcr.current = true;
    void import("./ocr").then(({ stopOCR }) => stopOCR()).catch(() => {});
  }
  function addAnnotation(kind: Annotation["kind"], color = "yellow") {
    if (!doc) return;
    const picked = sel;
    const item: Annotation = {
      id: crypto.randomUUID(),
      doc: doc.id,
      chapter,
      passage: picked?.text ?? currentChapter,
      anchor: picked?.anchor,
      offset: picked?.offset,
      cfi: picked?.cfi,
      kind,
      color,
      date: new Date().toISOString(),
    };
    if (kind === "note") setDraft({ ...item, title: "", note: "", collection: doc.collection });
    else {
      setAnnotations((list) => [item, ...list]);
      notify(kind === "bookmark" ? "Bookmark added" : "Highlight saved");
    }
    setSel(null);
    window.getSelection()?.removeAllRanges();
  }
  function bookmark() {
    if (!doc) return;
    if (bookmarked) {
      setAnnotations((list) =>
        list.filter((a) => !(a.doc === doc.id && a.chapter === chapter && a.kind === "bookmark")),
      );
      notify("Bookmark removed");
    } else addAnnotation("bookmark");
  }
  function wake() {
    if (!immersive && !pref.auto) return;
    setAwake(true);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setAwake(false), 2200);
  }
  async function toggleImmersive() {
    const entering = !immersive;
    setImmersive(entering);
    setAwake(entering);
    window.clearTimeout(idle.current);
    if (entering) idle.current = window.setTimeout(() => setAwake(false), 2200);
    setAppearance(false);
    setMenu("");
    if (entering) {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        // The in-app immersive layout remains available when browser fullscreen is unavailable.
      }
    } else if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }
  useEffect(() => {
    const syncFullscreen = () => {
      if (!document.fullscreenElement) setImmersive(false);
    };
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === "k") {
        e.preventDefault();
        openSearch("global");
        return;
      }
      if (mod && key === "o") {
        e.preventDefault();
        setImportOpen(true);
        return;
      }
      if (key === "escape") {
        if (draft) setDraft(null);
        else if (search) setSearch(null);
        else if (importOpen) setImportOpen(false);
        else if (docDialog) setDocDialog(null);
        else if (sel) setSel(null);
        else if (menu) setMenu("");
        else if (appearance) setAppearance(false);
        else if (immersive) setImmersive(false);
        else setGuide(null);
        return;
      }
      if (
        !readerVisible ||
        search ||
        draft ||
        importOpen ||
        docDialog ||
        (e.target instanceof HTMLElement &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      if (mod && e.shiftKey && key === "enter") {
        e.preventDefault();
        toggleImmersive();
        return;
      }
      if (mod && key === "b") {
        e.preventDefault();
        bookmark();
      }
      if (mod && ["+", "=", "-"].includes(key)) {
        e.preventDefault();
        set("size", Math.max(13, Math.min(30, pref.size + (key === "-" ? -1 : 1))));
      }
      if ((paged || fixedPDF) && !mod && ["arrowleft", "arrowright", "pageup", "pagedown"].includes(key)) {
        e.preventDefault();
        turn(["arrowright", "pagedown"].includes(key) ? 1 : -1);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  function onSelect() {
    const selection = window.getSelection();
    const text = selection?.toString().trim();
    if (
      !selection?.rangeCount ||
      !text ||
      !article.current?.contains(selection.anchorNode) ||
      !article.current?.contains(selection.focusNode)
    ) {
      setSel(null);
      return;
    }
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    const anchor = selection.anchorNode?.parentElement?.closest("[data-anchor]")?.id ?? "p0";
    const startSpan = range.startContainer.parentElement?.closest<HTMLElement>("[data-pdf-start]");
    let offset: number | undefined;
    if (startSpan) {
      try {
        const prefix = document.createRange();
        prefix.selectNodeContents(startSpan);
        prefix.setEnd(range.startContainer, range.startOffset);
        const normalizedPrefix = prefix.toString().replace(/\s+/g, " ");
        offset = Number(startSpan.dataset.pdfStart) + normalizedPrefix.trimStart().length;
      } catch {
        offset = undefined;
      }
    }
    setSel({
      text,
      anchor,
      offset,
      x: Math.max(156, Math.min(innerWidth - 156, rect.left + rect.width / 2)),
      y: rect.top < 95 ? rect.bottom + 54 : rect.top - 9,
    });
  }
  function onScroll() {
    if (!reader.current) return;
    const el = reader.current;
    if (pref.focus === "Focus paragraph" || pref.focus === "Focus line") {
      const readingLine = el.getBoundingClientRect().top + el.clientHeight * 0.38;
      const paragraphs = Array.from(article.current?.querySelectorAll<HTMLElement>("[data-anchor]") ?? []);
      const current = paragraphs.find((paragraph) => {
        const rect = paragraph.getBoundingClientRect();
        return rect.top <= readingLine && rect.bottom >= readingLine;
      });
      if (current && current.id !== focusId) setFocusId(current.id);
    }
    if (!doc || paged || fixedPDF || fixedEPUB) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) return;
    const value = Math.max(0, Math.min(100, Math.floor((el.scrollTop / max) * 100)));
    setDocuments((ds) =>
      ds.map((d) =>
        d.id === doc.id
          ? { ...d, progress: value, date: new Date().toISOString(), lastReadAt: new Date().toISOString() }
          : d,
      ),
    );
  }
  async function handleFiles(list: FileList | null) {
    if (!list?.length || importing) return;
    const valid = Array.from(list).filter((f) =>
      /\.(pdf|epub|html?|md|markdown|txt)$/i.test(f.name),
    );
    if (!valid.length) {
      notify("No supported files found");
      return;
    }
    setImporting(true);
    try {
      const imported = await Promise.all(
        valid.map(async (f) => {
          const ext = f.name.split(".").pop()?.toUpperCase() ?? "TXT";
          const format = ext === "HTM" ? "HTML" : ext === "MARKDOWN" ? "MD" : ext;
          let text = ["HTML", "MD", "TXT"].includes(format) ? await f.text() : undefined;
          if (format === "HTML" && text) {
            const parsed = new DOMParser().parseFromString(text, "text/html");
            parsed.querySelectorAll("script,style,noscript").forEach((n) => n.remove());
            text = parsed.body.textContent?.trim();
          }
          return {
            id: crypto.randomUUID(),
            title: f.name.replace(/\.[^.]+$/, "").replace(/[_-]/g, " "),
            author: "",
            format,
            progress: 0,
            collection: pref.language === "Português" ? "Livros para ler" : "Books to Read",
            cover: "paper",
            date: new Date().toISOString(),
            text,
            url: ["PDF", "EPUB"].includes(format) ? URL.createObjectURL(f) : undefined,
            missingFile: false,
          };
        }),
      );
      let stored = true;
      try {
        await Promise.all(
          imported.map((d, i) => (d.url ? putFile(d.id, valid[i]) : null)),
        );
      } catch {
        stored = false;
      }
      setDocuments((ds) => [...imported, ...ds]);
      setImportOpen(false);
      navigate("Library");
      notify(stored
        ? `${imported.length} ${imported.length === 1 ? "document" : "documents"} imported`
        : "Some book files could not be saved. Reimport them after freeing browser storage.");
    } catch {
      notify("The files couldn’t be opened. Please try again.");
    } finally {
      setImporting(false);
    }
  }
  const inputFiles = (e: ChangeEvent<HTMLInputElement>) => {
    void handleFiles(e.target.files);
    e.target.value = "";
  };
  function docAction(action: string, item: Doc) {
    setMenu("");
    if (action === "Open") {
      openDoc(item.id);
      return;
    }
    if (action === "Favorite") {
      setDocuments((ds) => ds.map((d) => (d.id === item.id ? { ...d, favorite: !d.favorite } : d)));
      notify(item.favorite ? "Removed from favorites" : "Added to favorites");
      return;
    }
    setDialogValue(action === "Rename" ? item.title : item.collection);
    setDocDialog({ action, id: item.id });
  }
  function saveDocAction() {
    if (!docDialog) return;
    const { id, action } = docDialog;
    if (action === "Remove") {
      const item = documents.find((d) => d.id === id);
      const link = item?.url;
      if (link) {
        URL.revokeObjectURL(link);
      }
      if (item?.format === "PDF" || item?.format === "EPUB") {
        void Promise.all([removeFile(id), removeOcrForDocument(id)]).catch(() => notify("Could not remove the stored file"));
      }
      setDocuments((ds) => ds.filter((d) => d.id !== id));
      setAnnotations((as) => as.filter((a) => a.doc !== id));
      if (screen === "Reader") navigate("Library");
      notify("Document removed");
    } else if (action === "Rename" && dialogValue.trim()) {
      setDocuments((ds) => ds.map((d) => (d.id === id ? { ...d, title: dialogValue.trim() } : d)));
      notify("Title updated");
    } else if (action === "Add to collection") {
      setDocuments((ds) => ds.map((d) => (d.id === id ? { ...d, collection: dialogValue } : d)));
      notify(`Added to ${dialogValue}`);
    }
    setDocDialog(null);
  }
  const resultQuery = query.trim().toLowerCase();
  const hits: { title: string; detail: string; meta: string; action: () => void }[] = [];
  if (resultQuery) {
    for (const d of documents.filter((d) => search === "global" || d.id === doc?.id)) {
      if (`${d.title} ${d.author} ${d.format}`.toLowerCase().includes(resultQuery))
        hits.push({
          title: d.title,
          detail: d.author,
          meta: d.format,
          action: () => openDoc(d.id),
        });
      const passages = d.format === "PDF" && pdfTextIndex?.docId === d.id
        ? pdfTextIndex.pages.map((text, index) => ({ text, index, anchor: "p0" }))
        : d.format === "EPUB" && d.id === doc?.id
          ? epubSearchHits.map((hit) => ({ text: hit.excerpt, index: hit.chapter, anchor: hit.cfi }))
          : (d.text ?? "").split(/\n\s*\n/).filter(Boolean).map((text, index) => ({ text, index, anchor: `p${index}` }));
      for (const p of passages)
        if (p.text.toLowerCase().includes(resultQuery)) {
          const at = p.text.toLowerCase().indexOf(resultQuery);
          hits.push({
            title: d.title,
            detail: (at > 42 ? "…" : "") + p.text.slice(Math.max(0, at - 42), at + 100),
            meta: `${d.format === "PDF" ? "Page" : d.format === "EPUB" ? "Chapter" : "Section"} ${p.index + 1}`,
            action: () => {
              const isOcrResult = d.format === "PDF" &&
                pdfScannedPages?.docId === d.id &&
                pdfScannedPages.pages.includes(p.index + 1);
              if (isOcrResult) set("pdfView", "Reflowable text");
              openDoc(d.id, p.index, p.anchor);
            },
          });
        }
    }
    if (search === "global")
      for (const c of allCollections)
        if (c.toLowerCase().includes(resultQuery))
          hits.push({
            title: c,
            detail: "Personal collection",
            meta: "Collection",
            action: () => {
              setSearch(null);
              navigate("Collections");
              setFilter("All documents");
              setLibraryQuery("");
              setCollection(c);
            },
          });
    for (const a of annotations.filter((a) => search === "global" || a.doc === doc?.id))
      if (`${a.passage} ${a.title ?? ""} ${a.note ?? ""}`.toLowerCase().includes(resultQuery))
        hits.push({
          title: a.title ?? "Saved passage",
          detail: `${a.note ?? ""} ${a.passage}`,
          meta: a.kind,
          action: () => openDoc(a.doc, a.chapter, a.cfi ?? a.anchor),
        });
  }
  const markQuery = (text: string) => {
    const at = text.toLowerCase().indexOf(resultQuery);
    return at < 0 || !resultQuery ? (
      text
    ) : (
      <>
        {text.slice(0, at)}
        <mark>{text.slice(at, at + resultQuery.length)}</mark>
        {text.slice(at + resultQuery.length)}
      </>
    );
  };
  const libraryDocs = documents
    .filter((d) => {
      const matches: Record<string, boolean> = {
        "All documents": true,
        Books: d.format === "EPUB",
        PDFs: d.format === "PDF",
        "HTML articles": d.format === "HTML",
        Markdown: d.format === "MD",
        "Recently opened": d.progress > 0,
        Unread: d.progress === 0,
        "In progress": d.progress > 0 && d.progress < 100,
        Completed: d.progress === 100,
        Favorites: !!d.favorite,
      };
      return (
        matches[filter] &&
        (!collection || d.collection === collection) &&
        `${d.title} ${d.author}`.toLowerCase().includes(libraryQuery.toLowerCase())
      );
    })
    .sort((a, b) =>
      sort === "Title"
        ? a.title.localeCompare(b.title)
        : sort === "Author"
          ? a.author.localeCompare(b.author)
          : sort === "Reading progress"
            ? b.progress - a.progress
            : sort === "Recently added"
              ? 0
              : sort === "Last modified" || sort === "Recently opened"
                ? Date.parse(b.lastReadAt ?? b.date) - Date.parse(a.lastReadAt ?? a.date)
                : 0,
    );
  const matchingNotes = annotations.filter(
    (a) =>
      (screen === "Highlights" ? a.kind === "highlight" : a.kind === "note") &&
      `${a.title ?? ""} ${a.passage} ${a.note ?? ""}`
        .toLowerCase()
        .includes(noteQuery.toLowerCase()) &&
      (!noteFilter ||
        (noteGroup === "By document" ? a.doc === noteFilter : a.collection === noteFilter)),
  );
  const primary = documents.find((d) => d.progress > 0) ?? documents[0];
  const dateLabel = (value?: string) => {
    if (!value || value === "Today") return pref.language === "Português" ? "Hoje" : "Today";
    if (value === "Yesterday") return pref.language === "Português" ? "Ontem" : value;
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString(pref.language === "Português" ? "pt-BR" : "en-US", { dateStyle: "medium" });
  };
  const historyDate = (item: Doc) => {
    if (item.date === "Today") return "Today";
    if (item.date === "Yesterday") return "Yesterday";
    const value = Date.parse(item.lastReadAt ?? item.date);
    if (!Number.isFinite(value)) return "Earlier";
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const day = new Date(value);
    day.setHours(0, 0, 0, 0);
    const delta = Math.round((today.getTime() - day.getTime()) / 86400000);
    return delta <= 0 ? "Today" : delta === 1 ? "Yesterday" : "Earlier";
  };
  const customBackground = /^#[\da-f]{6}$/i.test(pref.customBackground)
    ? pref.customBackground
    : defaults.customBackground;
  const customText = /^#[\da-f]{6}$/i.test(pref.customText) ? pref.customText : defaults.customText;
  const readerText = pref.customColors
    ? customText
    : pref.theme === "dark"
      ? "#e5e2d9"
      : pref.theme === "sepia"
        ? "#43382c"
        : "#282824";
  const readerBackground = pref.customColors
    ? customBackground
    : pref.theme === "dark"
      ? "#191a19"
      : pref.theme === "sepia"
        ? "#ebe0ca"
        : "#f5f3ee";
  const readerStyle = {
    "--r-font": fonts[pref.font],
    "--r-size": `${pref.size}px`,
    "--r-line": pref.line,
    "--r-space": `${pref.spacing}em`,
    "--r-width": `${pref.width}px`,
    "--r-letter": `${pref.letter}px`,
    "--r-margin": `${pref.margin}px`,
    "--r-align": pref.alignment,
    "--r-indent": pref.indent ? "1.5em" : "0",
    "--r-text": readerText,
    "--r-background": readerBackground,
    "--r-muted": `color-mix(in srgb, ${readerText} 84%, ${readerBackground})`,
    "--r-accent-text": readerText,
    "--r-accent": readerText,
    "--r-accent-bg": `color-mix(in srgb, ${readerText} 8%, ${readerBackground})`,
    "--r-warm": readerText,
    "--r-page-shadow": pref.pageShadow
      ? "0 12px 32px color-mix(in srgb, var(--r-text) 14%, transparent)"
      : "none",
    "--pdf-zoom":
      pref.fit === "Fit page"
        ? 0.85
        : pref.fit === "Crop margins"
          ? Math.max(1.2, pref.zoom / 100)
          : pref.zoom / 100,
  } as CSSProperties;
  const pdfColorMatrix = (() => {
    const channel = (hex: string, index: number) =>
      Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    const foreground = [0, 1, 2].map((index) => channel(customText, index));
    const background = [0, 1, 2].map((index) => channel(customBackground, index));
    return foreground
      .flatMap((ink, index) => {
        const delta = background[index] - ink;
        return [delta * 0.2126, delta * 0.7152, delta * 0.0722, 0, ink];
      })
      .concat([0, 0, 0, 1, 0])
      .join(" ");
  })();

  function para(text: string, index: number) {
    const id = `p${index}`;
    const marks = activeAnnotations
      .filter((a) => a.chapter === chapter && a.anchor === id && a.kind !== "bookmark")
      .map((a) => ({ ...a, start: text.indexOf(a.passage) }))
      .filter((a) => a.start >= 0)
      .sort((a, b) => a.start - b.start);
    const parts: ReactNode[] = [];
    let offset = 0;
    for (const m of marks) {
      if (m.start < offset) continue;
      parts.push(
        text.slice(offset, m.start),
        <mark key={m.id} className={`ink-${m.color}`}>
          {m.passage}
        </mark>,
      );
      offset = m.start + m.passage.length;
    }
    parts.push(text.slice(offset));
    return (
      <p
        id={id}
        data-anchor
        translate="no"
        key={id}
        className={focusId === id ? "focus-target" : ""}
        onMouseEnter={() => setFocusId(id)}
      >
        {parts}
      </p>
    );
  }
  const slider = (
    label: string,
    key: "size" | "line" | "spacing" | "width" | "letter" | "margin" | "zoom",
    min: number,
    max: number,
    step: number,
    unit = "",
  ) => (
    <label className="slider">
      <span>
        {label}
        <output>
          {pref[key]}
          {unit}
        </output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={pref[key]}
        onChange={(e) => {
          set(key, +e.target.value);
          if (key === "zoom") set("fit", "Custom zoom");
        }}
      />
    </label>
  );
  const toggle = (
    label: string,
    key:
      | "indent"
      | "images"
      | "footnotes"
      | "progress"
      | "auto"
      | "dim"
      | "large"
      | "contrast"
      | "reduced"
      | "pageShadow",
  ) => (
    <label className="toggle">
      <span>{label}</span>
      <input type="checkbox" checked={pref[key]} onChange={(e) => set(key, e.target.checked)} />
      <span className="switch" />
    </label>
  );
  const choice = (
    label: string,
    key: "font" | "alignment" | "mode" | "focus" | "view" | "startup" | "language" | "fit" | "pdfView",
    options: string[],
  ) => (
    <label className="choice">
      <span>{label}</span>
      <select value={pref[key]} onChange={(e) => set(key, e.target.value)}>
        {options.map((v) => (
          <option key={v} value={v}>{v}</option>
        ))}
      </select>
    </label>
  );
  const themes = (
    <div className="theme-options">
      {["light", "sepia", "dark"].map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={pref.theme === t}
          className={pref.theme === t ? "selected" : ""}
          onClick={() => setPref((current) => ({ ...current, theme: t, customColors: false }))}
        >
          <span className={`theme-demo demo-${t}`}>Aa</span>
          <span>{t[0].toUpperCase() + t.slice(1)}</span>
        </button>
      ))}
    </div>
  );
  const activePageColorPresetId = pageColorPresets.find(
    (preset) =>
      pref.customColors &&
      pref.customBackground.toLowerCase() === preset.background &&
      pref.customText.toLowerCase() === preset.text &&
      pref.pageShadow === preset.shadow,
  )?.id;
  const pageColorPicker = (
    <div className="reading-color-picker">
      <h4>Page color presets</h4>
      <div className="reading-color-grid">
        {pageColorPresets.map((preset) => (
          <button
            key={preset.id}
            className={`reading-color-preset ${activePageColorPresetId === preset.id ? "selected" : ""}`}
            type="button"
            aria-pressed={activePageColorPresetId === preset.id}
            onClick={() =>
              setPref((current) => ({
                ...current,
                customColors: true,
                customBackground: preset.background,
                customText: preset.text,
                pageShadow: preset.shadow,
              }))
            }
          >
            <span
              className="reading-color-sample"
              style={{
                background: preset.background,
                color: preset.text,
                boxShadow: preset.shadow ? `0 4px 10px color-mix(in srgb, ${preset.text} 18%, transparent)` : "none",
              }}
              aria-hidden="true"
            >
              Aa
            </span>
            <strong>{preset.label}</strong>
            <small>{preset.description}</small>
          </button>
        ))}
      </div>
      {toggle("Soft page shadow", "pageShadow")}
    </div>
  );
  const progressControl = (
    <div className="size-control">
      <IconButton
        icon={Minus}
        label="Decrease font size"
        onClick={() => set("size", Math.max(13, pref.size - 1))}
      />
      {slider("Font size", "size", 13, 30, 1, " px")}
      <IconButton
        icon={Plus}
        label="Increase font size"
        onClick={() => set("size", Math.min(30, pref.size + 1))}
      />
    </div>
  );
  const activePresetId = readingPresets.find(({ values }) =>
    Math.abs(pref.size - values.size) < 0.01 &&
    Math.abs(pref.line - values.line) < 0.01 &&
    Math.abs(pref.spacing - values.spacing) < 0.01 &&
    pref.width === values.width &&
    Math.abs(pref.letter - values.letter) < 0.01,
  )?.id;
  const presetPicker = (
    <div className="reading-preset-picker">
      <h4>Reading presets</h4>
      <div className="reading-preset-grid">
        {readingPresets.map((preset) => (
          <button
            key={preset.id}
            className="reading-preset"
            type="button"
            aria-pressed={activePresetId === preset.id}
            onClick={() => setPref((current) => ({ ...current, ...preset.values }))}
          >
            <span
              className="reading-preset-sample"
              style={{
                fontSize: `${Math.min(preset.values.size * 0.7, 17)}px`,
                lineHeight: preset.values.line,
                letterSpacing: `${preset.values.letter}px`,
                gap: `${Math.min(preset.values.spacing * 3, 6)}px`,
              }}
              aria-hidden="true"
            >
              <span>Aa</span>
              <span>Aa</span>
            </span>
            <strong>{preset.label}</strong>
            <small>{preset.description}</small>
          </button>
        ))}
      </div>
    </div>
  );
  const readPrefs = (
    <>
      <h3>Type and spacing</h3>
      {presetPicker}
      {choice("Reading font", "font", fontOptions)}
      {progressControl}
      {slider("Line height", "line", 1.2, 2.3, 0.05)}
      {slider("Paragraph spacing", "spacing", 0.5, 2, 0.1, " em")}
      {slider("Letter spacing", "letter", 0, 2, 0.1, " px")}
      <div className="segmented">
        {[
          ["Narrow", 530],
          ["Standard", 720],
          ["Wide", 880],
        ].map(([name, value]) => (
          <button
            key={name}
            aria-pressed={pref.width === value}
            onClick={() => set("width", Number(value))}
          >
            {name}
          </button>
        ))}
      </div>
      {slider("Column width", "width", 420, 920, 10, " px")}
      {slider("Side margins", "margin", 24, 112, 4, " px")}
    </>
  );
  function card(item: Doc) {
    return (
      <article className="doc-card" key={item.id}>
        <button className="doc-open" onClick={() => openDoc(item.id)}>
          <div className={`cover-stage stage-${item.cover}`}>
            <Cover doc={item} />
          </div>
          <span className="doc-title" translate="no">{item.title}</span>
          <span className="doc-author" translate="no">{item.author}</span>
        </button>
        <div className="doc-meta">
          <span className="badge">{item.format}</span>
          <Progress value={item.progress} />
          <span>{item.progress}%</span>
        </div>
        <div className="card-action">
          <IconButton
            icon={Ellipsis}
            label={`Actions for ${item.title}`}
            onClick={() => setMenu(menu === item.id ? "" : item.id)}
          />
          {menu === item.id && documentMenu(item)}
        </div>
      </article>
    );
  }
  const documentMenu = (item: Doc) => (
    <div className="menu">
      {["Open", "Add to collection", "Favorite", "Rename", "View information", "Remove"].map(
        (a) => (
          <button key={a} onClick={() => docAction(a, item)}>
            {a === "Favorite" && item.favorite
              ? "Unfavorite"
              : a === "Remove"
                ? "Remove from library"
                : a}
          </button>
        ),
      )}
    </div>
  );
  const annotationCard = (a: Annotation, small = false) => (
    <article className="annotation" key={a.id}>
      <div className="annotation-meta">
        <span className={`swatch ink-${a.color}`} />
        <span>
          {a.kind === "bookmark" ? "Bookmark" : a.kind === "note" ? "Note" : "Highlight"} · {dateLabel(a.date)}
        </span>
        {a.note !== undefined && (
          <IconButton icon={NotebookPen} label="Edit note" onClick={() => setDraft(a)} />
        )}
      </div>
      {a.title && <h3 translate="no">{a.title}</h3>}
      <blockquote translate="no">{a.passage}</blockquote>
      {a.note && <FormattedNote text={a.note} />}
      <button className="source-link" onClick={() => openDoc(a.doc, a.chapter, a.cfi ?? a.anchor)}>
        {small
          ? `Chapter ${String(a.chapter + 1).padStart(2, "0")}`
          : (documents.find((d) => d.id === a.doc)?.title ?? "Document")}{" "}
        <ArrowUpRight size={13} />
      </button>
    </article>
  );
  return (
    <TranslateTree language={pref.language}>
      <div
        className={`app theme-${pref.theme} ${rail ? "rail-small" : ""} ${immersive ? "immersive" : ""} ${pref.large ? "larger" : ""} ${pref.contrast ? "contrast" : ""} ${pref.reduced ? "reduced" : ""} ${pref.dim && readerVisible ? "dim" : ""}`}
      >
      {pref.customColors && (
        <svg aria-hidden="true" className="color-filter-defs">
          <filter id="margem-custom-page-colors" colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={pdfColorMatrix} />
          </filter>
        </svg>
      )}
      <aside className="sidebar" aria-label="Workspace">
        <div className="brand-row">
          <button className="brand" aria-label="Margem home" onClick={() => navigate("Home")}>
            <Brand />
            <span>
              Margem<span className="brand-period">.</span>
            </span>
          </button>
          <IconButton
            icon={PanelLeftClose}
            label="Collapse sidebar"
            onClick={() => setRail(true)}
          />
        </div>
        <button
          className="sidebar-search"
          onClick={() => openSearch("global")}
          title="Search (Ctrl or Cmd + K)"
        >
          <Search size={16} />
          <span>Search anything</span>
          <kbd>⌘ K</kbd>
        </button>
        <div className="nav-group">
          <div className="eyebrow sidebar-label">WORKSPACE</div>
          {nav.map(([label, Icon]) => (
            <button
              key={label}
              title={label}
              aria-current={
                screen === label || (readerVisible && label === "Library") ? "page" : undefined
              }
              className={`nav-btn ${screen === label || (readerVisible && label === "Library") ? "active" : ""}`}
              onClick={() => navigate(label)}
            >
              <Icon size={18} strokeWidth={1.65} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div className="sidebar-bottom">
          {primary && (
            <>
              <div className="eyebrow sidebar-label shelf-label">NOW READING</div>
              <button
                className="mini-book"
                onClick={() => openDoc(primary.id)}
                title={primary.title}
              >
                <Cover doc={primary} tiny />
                <span>
                  <strong translate="no">{primary.title}</strong>
                  <small>{primary.progress}% complete</small>
                </span>
                <ChevronRight size={14} />
              </button>
            </>
          )}
          <button
            className={`nav-btn ${screen === "Settings" ? "active" : ""}`}
            title="Settings"
            onClick={() => navigate("Settings")}
          >
            <Settings2 size={18} strokeWidth={1.65} />
            <span>Settings</span>
          </button>
          <div className="account">
            <button
              title="Local library and reading activity"
              onClick={() => navigate("Reading History")}
            >
              <span className="avatar">M</span>
              <span className="account-text">
                <strong>My library</strong>
                <small>
                  <i /> Local library
                </small>
              </span>
              <Ellipsis size={16} />
            </button>
          </div>
        </div>
      </aside>
      <main className="workspace">
        {readerVisible ? (
          <div className="reader-layout" onMouseMove={wake}>
            <header className={`reader-toolbar ${showTools ? "" : "tools-asleep"}`} onFocus={wake}>
              <div className="tool-start">
                <IconButton
                  className="expand-rail"
                  icon={PanelLeftOpen}
                  label="Expand sidebar"
                  onClick={() => setRail(false)}
                />
                <IconButton
                  icon={ArrowLeft}
                  label="Back to library"
                  onClick={() => navigate("Library")}
                />
                <span className="tool-divider" />
                <span className="tool-title" translate="no">{doc.title}</span>
                <span className="badge">{doc.format}</span>
              </div>
              <span className="toolbar-chapter">{currentChapter}</span>
              <div className="tool-actions">
                <IconButton
                  icon={Search}
                  label="Search this document"
                  onClick={() => openSearch("document")}
                />
                {fixedPDF && (
                  <IconButton
                    icon={ArrowUpRight}
                    label="Open PDF in another tab"
                    onClick={() => window.open(doc.url, "_blank", "noopener")}
                  />
                )}
                <IconButton
                  icon={Bookmark}
                  label={bookmarked ? "Remove bookmark" : "Bookmark (Ctrl or Cmd + B)"}
                  aria-pressed={bookmarked}
                  onClick={bookmark}
                />
                <button
                  className={`icon-btn type-btn ${appearance ? "pressed" : ""}`}
                  title="Reading settings"
                  aria-label="Reading settings"
                  aria-expanded={appearance}
                  onClick={() => {
                    setAppearance(!appearance);
                    setMenu("");
                  }}
                >
                  Aa
                </button>
                <span className="tool-divider" />
                <IconButton
                  icon={Columns2}
                  label="Toggle reading guide"
                  aria-pressed={!!guide}
                  onClick={() => setGuide(guide ? null : "contents")}
                />
                <IconButton
                  icon={Maximize}
                  label={immersive ? "Exit immersive mode" : "Immersive reading (Ctrl+Shift+Enter)"}
                  aria-pressed={immersive}
                  onClick={toggleImmersive}
                />
                <div className="menu-wrap">
                  <IconButton
                    icon={Ellipsis}
                    label="More reading options"
                    onClick={() => setMenu(menu === "reader" ? "" : "reader")}
                  />
                  {menu === "reader" && (
                    <div className="menu">
                      <button
                        onClick={() => {
                          toggleImmersive();
                          setMenu("");
                        }}
                      >
                        {immersive ? "Exit immersive mode" : "Immersive reading"} <kbd>Ctrl+Shift+Enter</kbd>
                      </button>
                      <button
                        onClick={() => {
                          setGuide("annotations");
                          setMenu("");
                        }}
                      >
                        Highlights & notes
                      </button>
                      {epub && (
                        <button
                          onClick={() => {
                            set("mode", paged ? "Continuous" : "Paginated");
                            setPage(0);
                            setMenu("");
                          }}
                        >
                          {paged ? "Continuous scrolling" : "Paginated reading"}
                        </button>
                      )}
                      {pdf && (
                        <button
                          onClick={() => {
                            set("pdfView", pref.pdfView === "Page layout" ? "Reflowable text" : "Page layout");
                            setMenu("");
                          }}
                        >
                          {pref.pdfView === "Page layout" ? "Read as reflowable text" : "Show original PDF page"}
                        </button>
                      )}
                      <button
                        disabled={!prev.current}
                        onClick={() => {
                          const p = prev.current;
                          if (p) openDoc(p.doc, undefined, undefined, p);
                          setMenu("");
                        }}
                      >
                        Previous position
                      </button>
                      <button onClick={() => docAction("View information", doc)}>
                        Document information
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </header>
            <div className={`reader-body ${guide && !immersive ? "has-guide" : ""}`}>
              <div
                className={`reading-scroll ${pref.focus === "Focus paragraph" ? "paragraph-focus" : ""} ${pref.focus === "Focus line" ? "line-focus" : ""}`}
                ref={reader}
                onScroll={onScroll}
                onMouseMove={(e) => {
                  if (pref.focus === "Reading ruler") setRuler(e.clientY);
                }}
              >
                {fixedEPUB ? (
                  <PdfLoadBoundary key={doc.id} language={pref.language}>
                    <Suspense fallback={<div className="pdf-loading" role="status">Opening EPUB…</div>}>
                      <EpubReader
                        key={doc.id}
                        url={doc.url!}
                        initialCfi={positions[doc.id]?.cfi}
                        targetCfi={epubTargetCfi}
                        mode={pref.mode === "Paginated" ? "Paginated" : "Continuous"}
                        readingStyle={readerStyle}
                        language={pref.language}
                        showImages={pref.images}
                        showFootnotes={pref.footnotes}
                        theme={pref.theme}
                        annotations={activeAnnotations}
                        onController={onEpubController}
                        onToc={onEpubToc}
                        onSpine={onEpubSpine}
                        onProgress={onEpubProgress}
                        onSelection={onEpubSelection}
                        onMetadata={onEpubMetadata}
                        onReady={onEpubReady}
                      />
                    </Suspense>
                  </PdfLoadBoundary>
                ) : fixedPDF ? (
                  <PdfLoadBoundary key={doc.id} language={pref.language}>
                    <Suspense fallback={<div className="pdf-loading" role="status">Opening PDF…</div>}>
                      <PdfPage
                        key={`${doc.id}-${chapter}`}
                        url={doc.url!}
                        page={chapter + 1}
                        fit={pref.fit}
                        zoom={pref.zoom}
                        theme={pref.theme}
                        onPageCount={onPdfPageCount}
                        articleRef={article}
                        onSelect={onSelect}
                        annotations={pdfHighlights}
                        onTurn={turn}
                        canTurnBack={chapter > 0}
                        canTurnForward={chapter < chapterList.length - 1}
                        customColors={pref.customColors}
                        viewMode={pref.pdfView}
                        readingStyle={readerStyle}
                        language={pref.language}
                        ocrText={currentPdfOcr}
                        onRequestOCR={() => void runOCRPage(chapter + 1)}
                        onUseOriginal={() => set("pdfView", "Page layout")}
                        ocrBusy={ocrBusy}
                        ocrProgress={ocrProgress}
                      />
                    </Suspense>
                  </PdfLoadBoundary>
                ) : missingBookFile ? (
                  <div className="pdf-missing">
                    <FileText size={30} strokeWidth={1.2} />
                    <h2>{pdf ? "PDF file unavailable" : "EPUB file unavailable"}</h2>
                    <p>The original file is no longer stored in this browser. Import it again to continue reading.</p>
                    <button className="button primary" onClick={() => setImportOpen(true)}>
                      <Upload size={16} /> Import file again
                    </button>
                  </div>
                ) : (
                  <article
                    ref={article}
                    onMouseUp={onSelect}
                    onKeyUp={(e) => {
                      if (e.shiftKey) onSelect();
                    }}
                    className={`reading-article ${pref.indent ? "indent" : ""}`}
                    style={readerStyle}
                  >
                    <div className="chapter-head">
                      <div className="eyebrow chapter-kicker"><span />DOCUMENT<span /></div>
                      <h1 translate="no">{doc.title}</h1>
                      <p className="chapter-subtitle" translate="no">{doc.author}</p>
                    </div>
                    {doc.text?.split(/\n\s*\n/).filter(Boolean).map(para)}
                    {!doc.text && <p>This file format cannot be displayed as flowing text.</p>}
                  </article>
                )}
                {pref.focus === "Reading ruler" && <div className="ruler" style={{ top: ruler }} />}
              </div>
              {guide && !immersive && (
                <aside className="guide" aria-label="Reading guide">
                  <div className="guide-heading">
                    <h2>Reading guide</h2>
                    <IconButton
                      icon={X}
                      label="Close reading guide"
                      onClick={() => setGuide(null)}
                    />
                  </div>
                  <div className="guide-book">
                    <Cover doc={doc} tiny />
                    <div>
                      <strong translate="no">{doc.title}</strong>
                      <span translate="no">{doc.author}</span>
                      <span className="guide-book-format">{doc.format} DOCUMENT</span>
                    </div>
                  </div>
                  <div className="guide-tabs">
                    <button
                      aria-pressed={guide === "contents"}
                      onClick={() => setGuide("contents")}
                    >
                      <ListTree size={15} /> Contents
                    </button>
                    <button
                      aria-pressed={guide === "annotations"}
                      onClick={() => setGuide("annotations")}
                    >
                      <Highlighter size={15} /> Annotations
                    </button>
                  </div>
                  {guide === "contents" ? (
                    <>
                      <label className="field guide-filter">
                        <Search size={15} />
                        <input
                          aria-label="Find a chapter"
                          placeholder="Find a chapter…"
                          value={chapterQuery}
                          onChange={(e) => setChapterQuery(e.target.value)}
                        />
                      </label>
                      <div className="toc">
                        <div className="eyebrow toc-label">{pdf ? "PAGES" : "CHAPTERS"}</div>
                        {tocEntries.map((item, i) =>
                          item.label.toLowerCase().includes(chapterQuery.toLowerCase()) && (
                            <div
                              key={`${item.href}-${i}`}
                              className={`toc-item ${item.index === chapter ? "current" : ""}`}
                            >
                              <div className="toc-row" style={{ paddingLeft: `${item.depth * 14}px` }}>
                                <button
                                  aria-current={item.index === chapter ? "location" : undefined}
                                  onClick={() => {
                                    if (!epub) jump(item.index);
                                    else {
                                      if (item.index >= 0) setChapter(item.index);
                                      if (epubTargetCfi === item.href) epubControls.current?.goTo(item.href);
                                      else setEpubTargetCfi(item.href);
                                    }
                                  }}
                                >
                                  <span className="toc-num">{String(i + 1).padStart(2, "0")}</span>
                                  <span translate="no">{item.label}</span>
                                </button>
                                {item.index >= 0 && item.index < chapter
                                  ? <Check size={14} className="toc-check" aria-label="Read" />
                                  : null}
                              </div>
                            </div>
                          ),
                        )}
                        {!tocEntries.some((item) =>
                          item.label.toLowerCase().includes(chapterQuery.toLowerCase()),
                        ) && <p className="muted guide-no-match">No matching chapters.</p>}
                      </div>
                    </>
                  ) : (
                    <div className="guide-annotations">
                      <div className="segmented">
                        {["All", "Highlights", "Notes", "Bookmarks"].map((t) => (
                          <button
                            key={t}
                            aria-pressed={guideTab === t}
                            onClick={() => setGuideTab(t)}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                      {activeAnnotations
                        .filter(
                          (a) => guideTab === "All" || `${a.kind}s` === guideTab.toLowerCase(),
                        )
                        .map((a) => annotationCard(a, true))}
                      {!activeAnnotations.some(
                        (a) => guideTab === "All" || `${a.kind}s` === guideTab.toLowerCase(),
                      ) && (
                        <Empty
                          title="Nothing saved here yet"
                          detail="Select a passage or add a bookmark as you read."
                        />
                      )}
                    </div>
                  )}
                  <div className="guide-foot">
                    <BookOpen size={15} strokeWidth={1.6} />
                    <span>{pdf ? "Fixed-layout document" : "One chapter at a time."}</span>
                  </div>
                </aside>
              )}
              {appearance && (
                <section className="appearance" aria-label="Reading settings">
                  <header>
                    <div>
                      <span className="eyebrow">MAKE IT YOURS</span>
                      <h2>Reading settings</h2>
                    </div>
                    <IconButton
                      icon={X}
                      label="Close reading settings"
                      onClick={() => setAppearance(false)}
                    />
                  </header>
                  <div className="appearance-content">
                    <h3>Appearance</h3>
                    {themes}
                    {pageColorPicker}
                    <h3>Custom colors</h3>
                    <div className="custom-color-controls">
                      <label className="custom-color-row">
                        <span>Background</span>
                        <span className="custom-color-value">
                          <input
                            type="color"
                            aria-label="Custom background color"
                            value={customBackground}
                            onChange={(event) =>
                              setPref((current) => ({
                                ...current,
                                customColors: true,
                                customBackground: event.target.value,
                              }))
                            }
                          />
                          <code>{customBackground.toUpperCase()}</code>
                        </span>
                      </label>
                      <label className="custom-color-row">
                        <span>Letter color</span>
                        <span className="custom-color-value">
                          <input
                            type="color"
                            aria-label="Custom letter color"
                            value={customText}
                            onChange={(event) =>
                              setPref((current) => ({
                                ...current,
                                customColors: true,
                                customText: event.target.value,
                              }))
                            }
                          />
                          <code>{customText.toUpperCase()}</code>
                        </span>
                      </label>
                      <button
                        className="source-link"
                        disabled={!pref.customColors}
                        onClick={() => set("customColors", false)}
                      >
                        Use selected theme
                      </button>
                    </div>
                    <p className="muted custom-color-note">
                      {pdf
                        ? "For fixed PDFs, colors are approximated by page brightness; photos and illustrations may also be tinted."
                        : "Choose any background and text color. The presets above remain available."}
                    </p>
                    {pdf ? (
                      <>
                        {choice("PDF view", "pdfView", ["Page layout", "Reflowable text"])}
                        {pref.pdfView === "Reflowable text" ? (
                          <>
                            {readPrefs}
                            <p className="muted">
                              Typography changes apply live to text extracted from this page. Scanned
                              pages without selectable text show a message; switch back to Page
                              layout to view them.
                            </p>
                          </>
                        ) : (
                          <>
                            {presetPicker}
                            <h3>Page layout</h3>
                            {choice("Page fit", "fit", [
                              "Fit width",
                              "Fit page",
                              "Custom zoom",
                              "Crop margins",
                            ])}
                            {slider("Zoom", "zoom", 60, 180, 5, "%")}
                            <p className="muted">
                              Reading presets and typography controls apply to EPUBs and reflowable
                              PDF text. Original PDF pages keep their layout.
                            </p>
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <h3>Typography</h3>
                        {readPrefs}
                      </>
                    )}
                    <h3>Reading preferences</h3>
                    {epub && (
                      <>
                        {choice("Default navigation", "mode", ["Continuous", "Paginated"])}
                        {choice("Alignment", "alignment", ["left", "justify"])}
                        {toggle("Indent first lines", "indent")}
                        {toggle("Show images", "images")}
                        {toggle("Show footnotes", "footnotes")}
                      </>
                    )}
                    {toggle("Show reading progress", "progress")}
                    {toggle("Auto-hide toolbar", "auto")}
                    <h3>Focus</h3>
                    {choice("Visual focus", "focus", [
                      "None",
                      "Focus line",
                      "Focus paragraph",
                      "Reading ruler",
                    ])}
                    {toggle("Dim surroundings", "dim")}
                    <button className="button secondary" onClick={toggleImmersive}>
                      <Maximize size={15} /> Enter immersive mode <kbd>Ctrl+Shift+Enter</kbd>
                    </button>
                  </div>
                </section>
              )}
            </div>
            {pref.progress && !immersive && (
              <footer className="reader-footer">
                <div className="footer-mode">
                  <span className="mode-dot" />
                  {pdf
                    ? `Page ${chapter + 1} of ${pdfPageCount}`
                    : paged
                      ? "Paginated reading"
                      : "Continuous reading"}
                </div>
                <div className="footer-progress">
                  <span>
                    {pdf ? "Page" : epub ? "Chapter" : "Document"} {String(chapter + 1).padStart(2, "0")}
                  </span>
                  <span className="footer-dot">·</span>
                  <span>{doc.progress}% complete</span>
                  <Progress value={doc.progress} />
                </div>
                <div className="footer-nav">
                  {(pdf || epub) && (
                    <>
                      <IconButton
                        icon={ChevronLeft}
                        label={paged ? "Previous page" : "Previous chapter"}
                        disabled={pdf ? chapter === 0 : false}
                        onClick={() => turn(-1)}
                      />
                      <IconButton
                        icon={ChevronRight}
                        label={paged ? "Next page" : "Next chapter"}
                        disabled={pdf ? chapter === pdfPageCount - 1 : false}
                        onClick={() => turn(1)}
                      />
                    </>
                  )}
                </div>
              </footer>
            )}
          </div>
        ) : (
          <>
            <header className="app-toolbar">
              <div>
                <IconButton
                  className="expand-rail"
                  icon={PanelLeftOpen}
                  label="Expand sidebar"
                  onClick={() => setRail(false)}
                />
                <span>{screen}</span>
              </div>
              <div>
                <IconButton
                  icon={Search}
                  label="Global search"
                  onClick={() => openSearch("global")}
                />
                <button className="button secondary" onClick={() => setImportOpen(true)}>
                  <Plus size={16} /> Import
                </button>
              </div>
            </header>
            <div className="app-scroll" key={screen}>
              <div className="page-shell">
                {screen === "Home" && (
                  <>
                    <div className="page-header">
                      <span className="eyebrow">YOUR READING ROOM</span>
                      <h1>{documents.length ? "Good afternoon." : "Make room for a good read."}</h1>
                      <p>
                        {documents.length
                          ? "Pick up where you left off."
                          : "A quiet, comfortable place to begin."}
                      </p>
                    </div>
                    {!documents.length && (
                      <section className="first-book-card">
                        <div className="first-book-art" aria-hidden="true">
                          <BookOpen size={38} strokeWidth={1.15} />
                          <span />
                        </div>
                        <div className="first-book-copy">
                          <span className="eyebrow">YOUR SPACE, YOUR PACE</span>
                          <h2>Bring one book into the room.</h2>
                          <p>
                            Settle into a page with a softer reading surface, a comfortable line
                            length, and a quiet view that gets out of the way.
                          </p>
                          <button className="button primary" onClick={() => setImportOpen(true)}>
                            <Plus size={16} /> Import your first book
                          </button>
                          <small>PDF, EPUB, HTML, Markdown, or plain text</small>
                        </div>
                      </section>
                    )}
                    {primary && (
                      <>
                        <h2 className="section-title">Continue reading</h2>
                        <section className="continue-card">
                          <Cover doc={primary} />
                          <div>
                            <span className="eyebrow">
                              {primary.format} <span className="divider-dot">·</span> LAST READ{" "}
              {dateLabel(primary.lastReadAt ?? primary.date).toUpperCase()}
                            </span>
                            <h2 translate="no">{primary.title}</h2>
                            <p translate="no">{primary.author}</p>
                            <div className="continue-progress">
                              <Progress value={primary.progress} />
                              <span>{primary.progress}% complete</span>
                            </div>
                            <button className="button primary" onClick={() => openDoc(primary.id)}>
                              <BookOpen size={16} /> Continue reading <ArrowRight size={15} />
                            </button>
                          </div>
                        </section>
                      </>
                    )}
                    {documents.length > 0 && (
                      <>
                        <div className="section-bar">
                          <h2 className="section-title">Recently opened</h2>
                          <button className="source-link" onClick={() => navigate("Library")}>
                            View library <ArrowRight size={15} />
                          </button>
                        </div>
                        <div className="book-grid">
                          {documents
                            .filter((d) => d.id !== primary?.id && d.progress > 0)
                            .slice(0, 4)
                            .map(card)}
                        </div>
                      </>
                    )}
                    {documents.length > 0 && (
                      <>
                        <div className="section-bar">
                          <h2 className="section-title">Collections</h2>
                          <button
                            className="source-link"
                            onClick={() => {
                              setCollection("");
                              navigate("Collections");
                            }}
                          >
                            All collections <ArrowRight size={15} />
                          </button>
                        </div>
                        <div className="collection-grid">
                          {allCollections.slice(0, 3).map((c) => (
                            <button
                              key={c}
                              onClick={() => {
                                navigate("Collections");
                                setFilter("All documents");
                                setLibraryQuery("");
                                setCollection(c);
                              }}
                            >
                              <Folder size={19} />
                              <span>
                                <strong translate="no">{c}</strong>
                                <small>
                                  {documents.filter((d) => d.collection === c).length} documents
                                </small>
                              </span>
                              <ChevronRight size={16} />
                            </button>
                          ))}
                        </div>
                        <div className="activity">
                          <Clock3 size={19} />
                          <span>
                            <strong>Reading activity</strong>
                            <small>
                              {documents.filter((d) => d.progress > 0).length} started ·{" "}
                              {documents.filter((d) => d.progress === 100).length} completed
                            </small>
                          </span>
                          <button className="source-link" onClick={() => navigate("Reading History")}>
                            View history <ArrowRight size={14} />
                          </button>
                        </div>
                      </>
                    )}
                  </>
                )}
                {(screen === "Library" || screen === "Collections") && (
                  <>
                    <div className="page-header">
                      <span className="eyebrow">YOUR READING ROOM</span>
                      <h1>{screen === "Library" ? "Your Library" : collection ? <span translate="no">{collection}</span> : "Collections"}</h1>
                      <p>
                        {screen === "Library"
                          ? "A quiet place for everything you want to read."
                          : collection
                            ? "Documents gathered in this collection."
                            : "Gather related reading in one place."}
                      </p>
                    </div>
                    {screen === "Collections" && !collection ? (
                      <div className="collection-grid">
                        {allCollections.map((c) => (
                          <button
                            key={c}
                            onClick={() => {
                              setFilter("All documents");
                              setLibraryQuery("");
                              setCollection(c);
                            }}
                          >
                            <Folder size={20} />
                            <span>
                              <strong translate="no">{c}</strong>
                              <small>
                                {documents.filter((d) => d.collection === c).length} documents
                              </small>
                            </span>
                            <ChevronRight size={16} />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <>
                        {screen === "Collections" && (
                          <button
                            className="source-link back-link"
                            onClick={() => setCollection("")}
                          >
                            <ArrowLeft size={15} /> All collections
                          </button>
                        )}
                        <div className="filter-bar">
                          <label className="field">
                            <Search size={16} />
                            <input
                              aria-label="Search library"
                              placeholder="Search your library…"
                              value={libraryQuery}
                              onChange={(e) => setLibraryQuery(e.target.value)}
                            />
                          </label>
                          <select
                            aria-label="Filter documents"
                            value={filter}
                            onChange={(e) => setFilter(e.target.value)}
                          >
                            {[
                              "All documents",
                              "Books",
                              "PDFs",
                              "HTML articles",
                              "Markdown",
                              "Recently opened",
                              "Unread",
                              "In progress",
                              "Completed",
                              "Favorites",
                            ].map((x) => (
                              <option key={x} value={x}>{x}</option>
                            ))}
                          </select>
                          <select
                            aria-label="Sort documents"
                            value={sort}
                            onChange={(e) => setSort(e.target.value)}
                          >
                            {[
                              "Recently opened",
                              "Recently added",
                              "Title",
                              "Author",
                              "Reading progress",
                              "Last modified",
                            ].map((x) => (
                              <option key={x} value={x}>{x}</option>
                            ))}
                          </select>
                          <div className="segmented view-toggle">
                            <IconButton
                              icon={LayoutGrid}
                              label="Grid view"
                              aria-pressed={pref.view === "Grid"}
                              onClick={() => set("view", "Grid")}
                            />
                            <IconButton
                              icon={List}
                              label="List view"
                              aria-pressed={pref.view === "List"}
                              onClick={() => set("view", "List")}
                            />
                          </div>
                        </div>
                        <p className="result-count">
                          {libraryDocs.length} {libraryDocs.length === 1 ? "document" : "documents"}
                        </p>
                        {!libraryDocs.length ? (
                          <Empty
                            title="No documents found"
                            detail="Try a different search or filter."
                          />
                        ) : pref.view === "Grid" ? (
                          <div className="book-grid">{libraryDocs.map(card)}</div>
                        ) : (
                          <div className="list-table">
                            {libraryDocs.map((item) => (
                              <div className="list-row" key={item.id}>
                                <button className="list-doc" onClick={() => openDoc(item.id)}>
                                  <Cover doc={item} tiny />
                                  <span>
                                    <strong translate="no">{item.title}</strong>
                                    <small translate="no">{item.author}</small>
                                  </span>
                                </button>
                                <span className="badge">{item.format}</span>
                                <span className="list-progress">
                                  <Progress value={item.progress} />
                                  {item.progress}%
                                </span>
                                <div className="menu-wrap">
                                  <IconButton
                                    icon={Ellipsis}
                                    label={`Actions for ${item.title}`}
                                    onClick={() => setMenu(menu === item.id ? "" : item.id)}
                                  />
                                  {menu === item.id && documentMenu(item)}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
                {(screen === "Notes" || screen === "Highlights") && (
                  <>
                    <div className="page-header">
                      <span className="eyebrow">IN THE MARGINS</span>
                      <h1>{screen}</h1>
                      <p>
                        {screen === "Notes"
                          ? "Ideas worth coming back to."
                          : "Passages you’ve saved along the way."}
                      </p>
                    </div>
                    <div className="filter-bar">
                      <label className="field">
                        <Search size={16} />
                        <input
                          aria-label={`Search ${screen.toLowerCase()}`}
                          placeholder={`Search ${screen.toLowerCase()}…`}
                          value={noteQuery}
                          onChange={(e) => setNoteQuery(e.target.value)}
                        />
                      </label>
                      <select
                        aria-label="Organize annotations"
                        value={noteGroup}
                        onChange={(e) => {
                          setNoteGroup(e.target.value);
                          setNoteFilter("");
                        }}
                      >
                        {["Recent", "By document", "By collection"].map((x) => (
                          <option key={x} value={x}>{x}</option>
                        ))}
                      </select>
                      {noteGroup !== "Recent" && (
                        <select
                          aria-label="Annotation filter"
                          value={noteFilter}
                          onChange={(e) => setNoteFilter(e.target.value)}
                        >
                          <option value="">
                            {noteGroup === "By document" ? "All documents" : "All collections"}
                          </option>
                          {noteGroup === "By document"
                            ? documents.map((d) => (
                                <option key={d.id} value={d.id} translate="no">
                                  {d.title}
                                </option>
                              ))
                            : allCollections.map((c) => <option key={c} value={c} translate="no">{c}</option>)}
                        </select>
                      )}
                    </div>
                    {matchingNotes.length ? (
                      <div className="notes-grid">
                        {matchingNotes.map((a) => annotationCard(a))}
                      </div>
                    ) : (
                      <Empty
                        title={`No ${screen.toLowerCase()} found`}
                        detail="Open a document and select a passage to save it here."
                      />
                    )}
                  </>
                )}
                {screen === "Reading History" && (
                  <>
                    <div className="page-header">
                      <span className="eyebrow">YOUR READING ROOM</span>
                    <h1>Reading History</h1>
                      <p>A record of where your reading has taken you.</p>
                    </div>
                    <div className="history-top">
                      <span>
                        <BookOpen size={17} />{" "}
                        <strong>
                          {documents.filter((d) => d.progress > 0).length} started
                        </strong>
                      </span>
                      <span>
                        <BookOpen size={17} />{" "}
                        <strong>
                          {documents.filter((d) => d.progress === 100).length} completed
                        </strong>
                      </span>
                    </div>
                    <div className="section-bar">
                      <h2 className="section-title">Recent reading</h2>
                      <select
                        aria-label="Filter history"
                        value={historyFilter}
                        onChange={(e) => setHistoryFilter(e.target.value)}
                      >
                        {["All dates", "Today", "Yesterday", "Earlier", "Completed"].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div className="list-table">
                      {documents
                        .filter(
                          (d) =>
                            d.progress > 0 &&
                            (historyFilter === "All dates" ||
                              (historyFilter === "Completed" ? d.progress === 100 : historyDate(d) === historyFilter)),
                        )
                        .map((d) => (
                          <div className="list-row history-row" key={d.id}>
                            <button className="list-doc" onClick={() => openDoc(d.id)}>
                              <Cover doc={d} tiny />
                              <span>
                                  <strong translate="no">{d.title}</strong>
                                  <small translate="no">{d.author}</small>
                              </span>
                            </button>
                            <span>{dateLabel(d.lastReadAt ?? d.date)}</span>
                            <span className="history-time">
                              {d.progress === 100 ? "Completed" : "In progress"}
                            </span>
                            <span className="list-progress">
                              <Progress value={d.progress} />
                              {d.progress}%
                            </span>
                          </div>
                        ))}
                    </div>
                    {!documents.some(
                      (d) =>
                        d.progress > 0 &&
                        (historyFilter === "All dates" ||
                          (historyFilter === "Completed" ? d.progress === 100 : historyDate(d) === historyFilter)),
                    ) && (
                      <Empty
                        title="No reading in this period"
                        detail="Choose another date to see your reading history."
                      />
                    )}
                  </>
                )}
                {screen === "Settings" && (
                  <>
                    <div className="page-header">
                      <span className="eyebrow">MARGEM PREFERENCES</span>
                      <h1>Settings</h1>
                      <p>Make this reading room your own.</p>
                    </div>
                    <div className="settings-grid">
                      <section>
                        <h2>General</h2>
                        {choice("Open on startup", "startup", ["Last document", "Home", "Library"])}
                        {choice("Library view", "view", ["Grid", "List"])}
                        {choice("Language", "language", ["English", "Português"])}
                        <p className="muted">The interface is available in English and Portuguese.</p>
                        <details>
                          <summary>Keyboard shortcuts</summary>
                          {[
                            ["Search", "⌘ / Ctrl K"],
                            ["Import", "⌘ / Ctrl O"],
                            ["Bookmark", "⌘ / Ctrl B"],
                            ["Adjust font size", "⌘ / Ctrl + / −"],
                            ["Turn page", "← / →"],
                            ["Immersive mode", "Ctrl + Shift + Enter"],
                            ["Close", "Esc"],
                          ].map(([name, key]) => (
                            <div className="shortcut" key={name}>
                              {name}
                              <kbd>{key}</kbd>
                            </div>
                          ))}
                        </details>
                      </section>
                      <section>
                        <h2>Reading</h2>
                        {themes}
                        {pageColorPicker}
                        {presetPicker}
                        {choice("Default font", "font", fontOptions)}
                        {slider("Font size", "size", 13, 30, 1, " px")}
                        {slider("Reading width", "width", 420, 920, 10, " px")}
                        {slider("Line height", "line", 1.2, 2.3, 0.05)}
                        {slider("Paragraph spacing", "spacing", 0.5, 2, 0.1, " em")}
                        {slider("Letter spacing", "letter", 0, 2, 0.1, " px")}
                        {choice("Navigation", "mode", ["Continuous", "Paginated"])}
                      </section>
                      <section>
                        <h2>Library</h2>
                        <p className="muted">
                          Your books and reading progress are saved only in this browser on this computer.
                        </p>
                      </section>
                      <section>
                        <h2>Accessibility</h2>
                        {toggle("Larger interface text", "large")}
                        {toggle("High contrast", "contrast")}
                        {toggle("Reduced motion", "reduced")}
                        <button
                          className="button secondary"
                          onClick={() =>
                            set("font", pref.font === "OpenDyslexic" ? "Georgia" : "OpenDyslexic")
                          }
                        >
                          {pref.font === "OpenDyslexic" ? "Turn off" : "Use"} OpenDyslexic
                        </button>
                        <p className="muted">
                          Press Tab to move between controls and Escape to close a panel.
                        </p>
                      </section>
                      <section>
                        <h2>Privacy & local data</h2>
                        <p className="muted">
                          PDF recognition runs on this device. No account or server is used for your books or notes.
                        </p>
                      </section>
                    </div>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </main>
      {sel && readerVisible && (
        <div
          className="selection-toolbar"
          style={{ left: sel.x, top: sel.y }}
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className="selection-colors">
            {colors.map((c) => (
              <button
                key={c}
                aria-label={`Highlight in ${c}`}
                title={`Highlight in ${c}`}
                className={`swatch ink-${c}`}
                onClick={() => addAnnotation("highlight", c)}
              />
            ))}
          </div>
          <IconButton icon={NotebookPen} label="Add note" onClick={() => addAnnotation("note")} />
          <IconButton
            icon={Files}
            label="Copy selection"
            onClick={() => {
              if (!navigator.clipboard?.writeText) notify("Clipboard unavailable");
              else
                void navigator.clipboard
                  .writeText(sel.text)
                  .then(() => notify("Copied to clipboard"))
                  .catch(() => notify("Clipboard unavailable"));
              setSel(null);
            }}
          />
          <IconButton
            icon={Search}
            label="Search selection"
            onClick={() => openSearch("global", sel.text)}
          />
          <IconButton
            icon={Bookmark}
            label="Bookmark selection"
            onClick={() => addAnnotation("bookmark")}
          />
        </div>
      )}
      {search && (
        <Modal
          title={search === "global" ? "Search Margem" : "Search this document"}
          close={() => setSearch(null)}
          className="search-modal"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!loading && !indexingPdf) hits[0]?.action();
            }}
          >
            <label className="field search-field">
              <Search size={19} />
              <input
                autoFocus
                aria-label="Search query"
                placeholder={
                  search === "global"
                    ? "Titles, authors, passages, notes…"
                    : "Find a word or passage…"
                }
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" && !loading && !indexingPdf) {
                    e.preventDefault();
                    document
                      .querySelector<HTMLButtonElement>("#margem-search-results button")
                      ?.focus();
                  }
                }}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <kbd>Esc</kbd>
            </label>
          </form>
          <div
            className="search-results"
            id="margem-search-results"
            onKeyDown={(e) => {
              if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
              const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
              const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
              const next = buttons[current + (e.key === "ArrowDown" ? 1 : -1)];
              e.preventDefault();
              if (next) next.focus();
              else if (e.key === "ArrowUp")
                document.querySelector<HTMLInputElement>(".search-field input")?.focus();
            }}
          >
            {search === "document" && pdf && pdfScannedPages?.docId === doc?.id && pdfScannedPages.pages.length > 0 && (
              <div className="search-ocr-action">
                <span>
                  {pdfScannedPages.pages.length} scanned pages can be recognized locally to include them in search.
                </span>
                <button className="button secondary" type="button" disabled={ocrBusy} onClick={() => void runOCRSearch()}>
                  {ocrBusy ? `Recognizing pages… ${ocrProgress}%` : "Recognize scanned pages and search"}
                </button>
                {ocrBusy && (
                  <button
                    className="source-link"
                    type="button"
                    onClick={cancelOcrWork}
                  >
                    Cancel OCR
                  </button>
                )}
              </div>
            )}
            {loading || indexingPdf ? (
              <p className="search-status" role="status">
                {indexingPdf ? "Indexing PDF pages…" : "Looking through your reading room…"}
              </p>
            ) : !resultQuery ? (
              <Empty
                title="What are you looking for?"
                detail="Try “time”, “Morgan Housel”, or “attention”."
              />
            ) : !hits.length ? (
              <Empty title="No results" detail="Try a shorter phrase or another term." />
            ) : (
              hits.slice(0, 20).map((h, i) => (
                <button className="search-hit" key={i} onClick={h.action}>
                  <span>
                    <strong translate="no">{markQuery(h.title)}</strong>
                    <small translate="no">{markQuery(h.detail)}</small>
                  </span>
                  <span className="badge">{h.meta}</span>
                  <ArrowUpRight size={15} />
                </button>
              ))
            )}
          </div>
        </Modal>
      )}
      {importOpen && (
        <Modal title="Import documents" close={() => setImportOpen(false)}>
          <p className="modal-intro">
            Bring your books, papers, and articles into Margem. Files are opened locally.
          </p>
          <div
            className="dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFiles(e.dataTransfer.files);
            }}
          >
            <Upload size={26} strokeWidth={1.4} />
            <strong>{importing ? "Adding documents…" : "Drop your files here"}</strong>
            <span>
              {importing ? "Preparing your library" : "or choose files from your computer"}
            </span>
            <button
              className="button primary"
              disabled={importing}
              onClick={() => files.current?.click()}
            >
              Browse files
            </button>
            {importing && <Progress value={65} />}
          </div>
          <div className="import-footer">
            <span>PDF · EPUB · HTML · Markdown · TXT</span>
            <button
              className="source-link"
              disabled={importing}
              onClick={() => folder.current?.click()}
            >
              <Folder size={16} /> Import folder
            </button>
          </div>
          <input
            ref={files}
            hidden
            type="file"
            multiple
            accept=".pdf,.epub,.html,.htm,.md,.markdown,.txt"
            onChange={inputFiles}
          />
          <input
            ref={folder}
            hidden
            type="file"
            multiple
            {...{ webkitdirectory: "" }}
            onChange={inputFiles}
          />
        </Modal>
      )}
      {draft && (
        <Modal
          title={annotations.some((a) => a.id === draft.id) ? "Edit note" : "Add a note"}
          close={() => setDraft(null)}
        >
          <form
            className="note-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.note?.trim()) return;
              setAnnotations((as) =>
                as.some((a) => a.id === draft.id)
                  ? as.map((a) => (a.id === draft.id ? draft : a))
                  : [draft, ...as],
              );
              setDraft(null);
              notify("Note saved");
            }}
          >
            <blockquote translate="no">{draft.passage}</blockquote>
            <small className="muted">
              {documents.find((d) => d.id === draft.doc)?.title} · Chapter {draft.chapter + 1}
            </small>
            <input
              aria-label="Note title"
              autoFocus
              placeholder="Note title"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
            <div className="editor-tools">
              {[
                ["Bold", "**", "**"],
                ["Italic", "_", "_"],
                ["List", "\n- ", ""],
                ["Link", "[", "](https://)"],
              ].map(([label, before, after]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    const area = document.getElementById("note-editor") as HTMLTextAreaElement;
                    const value = draft.note ?? "";
                    const a = area.selectionStart,
                      b = area.selectionEnd;
                    setDraft({
                      ...draft,
                      note: value.slice(0, a) + before + value.slice(a, b) + after + value.slice(b),
                    });
                    requestAnimationFrame(() => {
                      area.focus();
                      area.setSelectionRange(a + before.length, b + before.length);
                    });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <textarea
              id="note-editor"
              aria-label="Note text"
              placeholder="What did this passage make you think about?"
              rows={5}
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
            <label className="choice">
              <span>Collection</span>
              <select
                value={draft.collection}
                onChange={(e) => setDraft({ ...draft, collection: e.target.value })}
              >
                {allCollections.map((c) => (
                  <option key={c} value={c} translate="no">{c}</option>
                ))}
              </select>
            </label>
            <div className="dialog-actions">
              <button type="button" className="button ghost" onClick={() => setDraft(null)}>
                Cancel
              </button>
              <button className="button primary" disabled={!draft.note?.trim()}>
                Save note
              </button>
            </div>
          </form>
        </Modal>
      )}
      {docDialog &&
        (() => {
          const d = documents.find((x) => x.id === docDialog.id);
          if (!d) return null;
          return (
            <Modal
              title={docDialog.action === "Remove" ? "Remove from library" : docDialog.action}
              close={() => setDocDialog(null)}
            >
              {docDialog.action === "View information" ? (
                <div className="document-info">
                  <Cover doc={d} />
                  <div>
                    <h3 translate="no">{d.title}</h3>
                    <p translate="no">{d.author}</p>
                    <p>
                      {d.format} · <span translate="no">{d.collection}</span>
                    </p>
                    <p>
                      {d.progress}% complete · {dateLabel(d.lastReadAt ?? d.date)}
                    </p>
                  </div>
                </div>
              ) : (
                <form
                  className="note-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveDocAction();
                  }}
                >
                  {docDialog.action === "Rename" ? (
                    <input
                      autoFocus
                      aria-label="Document title"
                      value={dialogValue}
                      onChange={(e) => setDialogValue(e.target.value)}
                    />
                  ) : docDialog.action === "Add to collection" ? (
                    <select
                      aria-label="Choose collection"
                      value={dialogValue}
                      onChange={(e) => setDialogValue(e.target.value)}
                    >
                      {allCollections.map((c) => (
                        <option key={c} value={c} translate="no">{c}</option>
                      ))}
                    </select>
                  ) : (
                    <p className="modal-intro">
                      Remove “<span translate="no">{d.title}</span>” and its annotations from this library? The source file on your computer will stay unchanged.
                    </p>
                  )}
                  <div className="dialog-actions">
                    <button
                      type="button"
                      className="button ghost"
                      onClick={() => setDocDialog(null)}
                    >
                      Cancel
                    </button>
                    <button
                      className="button primary"
                      disabled={!dialogValue.trim() && docDialog.action === "Rename"}
                    >
                      {docDialog.action === "Remove" ? "Remove" : "Save"}
                    </button>
                  </div>
                </form>
              )}
            </Modal>
          );
        })()}
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
          <IconButton icon={X} label="Dismiss notification" onClick={() => setToast("")} />
        </div>
      )}
      </div>
    </TranslateTree>
  );
}
