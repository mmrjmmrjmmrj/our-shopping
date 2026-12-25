// User-scoped snapshots. Only a locally authenticated session can open its workspace.
const database = new Promise((resolve, reject) => {
  const req = indexedDB.open("our-shopping-v1", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("snapshots");
  req.onerror = () => reject(req.error);
  req.onsuccess = () => resolve(req.result);
});
async function transact(mode, operation) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("snapshots", mode);
    const req = operation(tx.objectStore("snapshots"));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}
export async function loadLocal(uid) {
  const entry = await transact("readonly", (s) => s.get(uid));
  if (!entry) return null;
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: entry.iv },
    entry.key,
    entry.bytes,
  );
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function saveLocal(uid, state) {
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(state)),
  );
  await transact("readwrite", (s) => s.put({ key, iv, bytes }, uid));
}
export const clearLocal = (uid) => transact("readwrite", (s) => s.delete(uid));
export function applyChange(data, change) {
  const copy = { ...data, revision: data.revision + 1 };
  for (const k of ["ready", "budget", "route"])
    if (k in change) copy[k] = change[k];
  for (const k of ["cart", "products", "needs"])
    if (change[k]) {
      const rows = new Map(data[k].map((r) => [r.id, r]));
      for (const r of change[k]) {
        if (r.remove || r.resolved) rows.delete(r.id);
        else
          rows.set(
            r.id,
            k === "products" ? { prices: [], unit: "יחידה", ...r } : r,
          );
      }
      copy[k] = [...rows.values()];
    }
  if (change.purchase) copy.history = [change.purchase, ...data.history];
  return copy;
}
