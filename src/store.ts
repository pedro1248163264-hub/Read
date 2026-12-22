import { retiredDocIds } from "./content";

const KEY = "margem-state-v1";
const retired = new Set(retiredDocIds);
const cleanPosition = (value: any) => {
  if (!value || typeof value !== "object") return null;
  return {
    chapter: Number.isInteger(value.chapter) && value.chapter >= 0 ? value.chapter : 0,
    page: Number.isInteger(value.page) && value.page >= 0 ? value.page : 0,
    scroll: Number.isFinite(value.scroll) && value.scroll >= 0 ? value.scroll : 0,
    ...(typeof value.cfi === "string" ? { cfi: value.cfi } : {}),
    ...(Number.isFinite(value.progress) ? { progress: Math.max(0, Math.min(100, value.progress)) } : {}),
  };
};

function cleanSaved(state: any) {
  if (!state || typeof state !== "object") return {};
  const documents = Array.isArray(state.documents)
    ? state.documents.filter(
        (d: any) => d && typeof d.id === "string" && typeof d.title === "string" && !retired.has(d.id),
      )
    : [];
  const annotations = Array.isArray(state.annotations)
    ? state.annotations.filter(
        (a: any) =>
          a &&
          typeof a.id === "string" &&
          typeof a.doc === "string" &&
          typeof a.passage === "string" &&
          !retired.has(a.doc) &&
          !["a1", "a2", "a3"].includes(a.id),
      )
    : [];
  const positions =
    state.positions && typeof state.positions === "object" && !Array.isArray(state.positions)
      ? Object.fromEntries(
          Object.entries(state.positions)
            .filter(([id]) => !retired.has(id))
            .map(([id, value]) => [id, cleanPosition(value)] as const)
            .filter((entry) => entry[1] !== null),
        )
      : {};
  const currentPosition = cleanPosition(state);
  return {
    ...state,
    pref: state.pref && typeof state.pref === "object" && !Array.isArray(state.pref) ? state.pref : {},
    documents,
    annotations,
    positions,
    docId: typeof state.docId === "string" && !retired.has(state.docId) ? state.docId : "",
    chapter: currentPosition?.chapter ?? 0,
    page: currentPosition?.page ?? 0,
    scroll: currentPosition?.scroll ?? 0,
  };
}

export let saved: any = {};
try { saved = cleanSaved(JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}); } catch { saved = {}; }

export function save(state: object) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
function db(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open("margem-files", 2);
    r.onupgradeneeded = () => {
      const database = r.result;
      if (!database.objectStoreNames.contains("files")) database.createObjectStore("files");
      if (!database.objectStoreNames.contains("ocr")) database.createObjectStore("ocr");
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function run<T>(
  mode: IDBTransactionMode,
  op: (s: IDBObjectStore) => IDBRequest<T>,
  store = "files",
): Promise<T> {
  const d = await db();
  return new Promise((ok, fail) => {
    try {
      const t = d.transaction(store, mode);
      const r = op(t.objectStore(store));
      t.oncomplete = () => { d.close(); ok(r.result); };
      t.onerror = t.onabort = () => { d.close(); fail(t.error); };
    } catch (error) {
      d.close();
      fail(error);
    }
  });
}
export const putFile = (id: string, file: Blob) => run("readwrite", (s) => s.put(file, id));
export const removeFile = (id: string) => run("readwrite", (s) => s.delete(id));
export const putOcr = (key: string, value: unknown) =>
  run("readwrite", (s) => s.put(value, key), "ocr");
export const getOcr = <T,>(key: string) =>
  run<T | undefined>("readonly", (s) => s.get(key), "ocr");
export async function removeOcrForDocument(id: string) {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    try {
      const transaction = database.transaction("ocr", "readwrite");
      const cursor = transaction.objectStore("ocr").openKeyCursor(
        IDBKeyRange.bound(`${id}:`, `${id}:\uffff`),
      );
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (!item) return;
        item.delete();
        item.continue();
      };
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    } catch (error) {
      database.close();
      reject(error);
    }
  });
}
export async function clearFiles() {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    try {
      const transaction = database.transaction(["files", "ocr"], "readwrite");
      transaction.objectStore("files").clear();
      transaction.objectStore("ocr").clear();
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    } catch (error) {
      database.close();
      reject(error);
    }
  });
}
// Recria os links dos PDFs importados (links blob: não sobrevivem ao fechar o app)
export async function restoreFiles() {
  const documents = (saved.documents ?? []).filter(
    (d: any) => d.url || d.format === "EPUB" || d.format === "PDF",
  );
  if (!documents.length) return;
  let files: (Blob | undefined)[] = [];
  try {
    const database = await db();
    files = await new Promise((resolve, reject) => {
      try {
        const transaction = database.transaction("files", "readonly");
        const results: (Blob | undefined)[] = new Array(documents.length);
        documents.forEach((document: any, index: number) => {
          const request = transaction.objectStore("files").get(document.id);
          request.onsuccess = () => { results[index] = request.result; };
        });
        transaction.oncomplete = () => { database.close(); resolve(results); };
        transaction.onerror = transaction.onabort = () => {
          database.close();
          reject(transaction.error);
        };
      } catch (error) {
        database.close();
        reject(error);
      }
    });
  } catch {
    files = [];
  }
  documents.forEach((document: any, index: number) => {
    const file = files[index];
    document.url = file ? URL.createObjectURL(file) : undefined;
    document.missingFile = !file && ["EPUB", "PDF"].includes(document.format);
  });
}
