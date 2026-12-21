const KEY = "margem-state-v1";
export let saved: any = {};
try { saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch { saved = {}; }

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
