export type Doc = {
  id: string;
  title: string;
  author: string;
  format: string;
  progress: number;
  collection: string;
  cover: string;
  date: string;
  lastReadAt?: string;
  favorite?: boolean;
  text?: string;
  url?: string;
  missingFile?: boolean;
};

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
  cfi?: string;
  kind: "highlight" | "note" | "bookmark";
  date: string;
};

export const fontOptions = [
  "Georgia",
  "System Serif",
  "System Sans",
  "OpenDyslexic",
];
