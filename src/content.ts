export type Doc = {
  id: string;
  title: string;
  author: string;
  format: string;
  progress: number;
  collection: string;
  cover: string;
  minutes: number;
  date: string;
  favorite?: boolean;
  text?: string;
  url?: string;
};

export const docs: Doc[] = [];

// IDs usados pelos documentos de exemplo removidos. Mantidos apenas para limpar
// estados antigos salvos no navegador.
export const retiredDocIds = [
  "money",
  "deep",
  "thinking",
  "design",
  "notes",
  "stoic",
  "attention",
  "systems",
  "trees",
  "walk",
  "slow",
  "margin",
  "queue",
];

export const collections: string[] = [];

export const chapters: string[] = [];
export const chapterSummaries: string[] = [];
export const chapterSubtitle = "";
export const moneyParagraphs: string[] = [];
export const pullQuote = "";
export const excerpts: Record<string, string> = {};

export type Annotation = {
  id: string;
  doc: string;
  chapter: number;
  passage: string;
  color: string;
  title?: string;
  note?: string;
  collection?: string;
  anchor?: string;
  offset?: number;
  kind: "highlight" | "note" | "bookmark";
  date: string;
};

export const initialAnnotations: Annotation[] = [];

export const fontOptions = [
  "Literata",
  "Source Serif 4",
  "Georgia",
  "Inter",
  "Atkinson Hyperlegible",
  "OpenDyslexic",
];
export const timeLabel = (min: number) =>
  min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min} min`;
