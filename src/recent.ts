export type Recent = { key: string; name: string; size: number; type: string; at: number; file: File }

const KEEP = 8
// shortcut: files over 100 MB are not remembered to spare quota, raise it if people want big files back
const MAX = 100 * 1024 * 1024

let db: Promise<IDBDatabase> | undefined
const open = () =>
  (db ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('locadocs', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('recent', { keyPath: 'key' })
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  }))

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const t = (await open()).transaction('recent', mode)
  const req = fn(t.objectStore('recent'))
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve(req.result)
    t.onerror = t.onabort = () => reject(t.error)
  })
}

export const list = async () => (await tx<Recent[]>('readonly', (s) => s.getAll())).sort((a, b) => b.at - a.at)
export const remove = (key: string) => tx('readwrite', (s) => s.delete(key))
export const clear = () => tx('readwrite', (s) => s.clear())

let persisted: Promise<boolean> | undefined
// Same key for the same file, so reopening it only bumps `at`.
export async function put(file: File) {
  if (file.size > MAX) return
  const { name, size, type } = file
  await tx('readwrite', (s) => s.put({ key: `${name}:${size}:${file.lastModified}`, name, size, type, at: Date.now(), file } satisfies Recent))
  for (const r of (await list()).slice(KEEP)) await remove(r.key)
  persisted ??= navigator.storage?.persist()
}
