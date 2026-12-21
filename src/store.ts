import { retiredDocIds } from "./content";

const KEY = "margem-state-v1";
const retired = new Set(retiredDocIds);

function cleanSaved(state: any) {
  if (!state || typeof state !== "object") return {};
  const documents = Array.isArray(state.documents)
    ? state.documents.filter((d: any) => d && !retired.has(d.id))
    : state.documents;
  const annotations = Array.isArray(state.annotations)
    ? state.annotations.filter(
        (a: any) => a && !retired.has(a.doc) && !["a1", "a2", "a3"].includes(a.id),
      )
    : state.annotations;
  const positions =
    state.positions && typeof state.positions === "object"
      ? Object.fromEntries(Object.entries(state.positions).filter(([id]) => !retired.has(id)))
      : state.positions;
  return {
    ...state,
    documents,
    annotations,
    positions,
    docId: retired.has(state.docId) ? "" : state.docId,
  };
}

export let saved: any = {};
try { saved = cleanSaved(JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}); } catch { saved = {}; }

export function save(state: object) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
function db(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open("margem-files", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, fail) => {
    const t = d.transaction("files", mode);
    const r = op(t.objectStore("files"));
    t.oncomplete = () => { d.close(); ok(r.result); };
    t.onerror = t.onabort = () => { d.close(); fail(t.error); };
  });
}
export const putFile = (id: string, file: Blob) => run("readwrite", (s) => s.put(file, id));
export const removeFile = (id: string) => run("readwrite", (s) => s.delete(id));
// Recria os links dos PDFs importados (links blob: não sobrevivem ao fechar o app)
export async function restoreFiles() {
  for (const d of saved.documents ?? []) {
    if (!d.url) continue;
    try {
      const file = await run<Blob>("readonly", (s) => s.get(d.id));
      d.url = file ? URL.createObjectURL(file) : undefined;
    } catch { d.url = undefined; }
  }
}
