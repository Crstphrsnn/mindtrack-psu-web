import { api } from './api';

// Compatibility interface to preserve existing MindTrack services and PWA UI.
// EVERY read/write passes through the API's authorization checks (not a direct SQL connection).
export const db = { provider: 'mysql' };
export const auth = { currentUser: null };
export const firebaseEnabled = true; // Legacy UI flag, now indicates API backend availability.

const randomId = () => globalThis.crypto?.randomUUID?.() || `mt_${Date.now()}_${Math.random().toString(36).slice(2)}`;
export function collection(_db, name) { return { collection: name, path: name, type: 'collection' }; }
export function doc(first, collectionOrId, id) {
  if (first?.type === 'collection') {
    const uid = collectionOrId || randomId();
    return { collection: first.collection, id: uid, path: `${first.collection}/${uid}` };
  }
  const resultId = id || randomId();
  return { collection: collectionOrId, id: resultId, path: `${collectionOrId}/${resultId}` };
}
export function where(field, op, value) { return { type: 'where', field, op, value }; }
export function orderBy(field, direction = 'asc') { return { type: 'orderBy', field, direction }; }
export function query(reference, ...clauses) { return { ...reference, clauses }; }
export function serverTimestamp() { return { __serverTimestamp: true }; }
export class Timestamp { constructor(value) { this.value = value; } toDate() { return new Date(this.value); } }

function asDoc(row, reference) {
  const id = row?.id || reference?.id || '';
  const data = row?.data ?? null;
  return {
    id,
    ref: { collection: reference?.collection, id },
    version: row?.version ?? null,
    exists: () => data !== null,
    data: () => data,
  };
}
function asQuery(rows, reference) { return { docs: rows.map(row => asDoc(row, reference)), empty: rows.length === 0, size: rows.length }; }
export async function getDoc(reference) {
  const params = new URLSearchParams({ collection: reference.collection, id: reference.id });
  return asDoc(await api(`/docs/get?${params.toString()}`), reference);
}
export async function getDocs(reference) {
  const data = await api('/docs/query', { method: 'POST', body: { collection: reference.collection, clauses: reference.clauses || [] } });
  return asQuery(data.rows || [], reference);
}
export async function commit(operations, reads = []) {
  const result = await api('/docs/commit', { method: 'POST', body: { operations, reads } });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('mindtrack:mysql-changed'));
  return result;
}
export async function setDoc(reference, data, options = {}) {
  await commit([{ type: 'set', collection: reference.collection, id: reference.id, data, merge: Boolean(options.merge) }]);
}
export async function addDoc(reference, data) {
  const item = doc(reference);
  await setDoc(item, data);
  return item;
}
export async function updateDoc(reference, data) { await commit([{ type: 'update', collection: reference.collection, id: reference.id, data }]); }
export async function deleteDoc(reference) { await commit([{ type: 'delete', collection: reference.collection, id: reference.id }]); }
export function writeBatch() {
  const operations = [];
  return {
    set(ref, data, opts = {}) { operations.push({ type: 'set', collection: ref.collection, id: ref.id, data, merge: Boolean(opts.merge) }); },
    update(ref, data) { operations.push({ type: 'update', collection: ref.collection, id: ref.id, data }); },
    delete(ref) { operations.push({ type: 'delete', collection: ref.collection, id: ref.id }); },
    commit: () => commit(operations),
  };
}
export async function runTransaction(_db, callback) {
  // Optimistic concurrency: the API locks read rows and validates all versions atomically.
  for (let attempt = 0; attempt < 4; attempt++) {
    const reads = new Map();
    const operations = [];
    const tx = {
      async get(ref) {
        const snap = await getDoc(ref);
        reads.set(`${ref.collection}/${ref.id}`, { collection: ref.collection, id: ref.id, version: snap.version });
        return snap;
      },
      set(ref, data, opts = {}) { operations.push({ type: 'set', collection: ref.collection, id: ref.id, data, merge: Boolean(opts.merge) }); },
      update(ref, data) { operations.push({ type: 'update', collection: ref.collection, id: ref.id, data }); },
      delete(ref) { operations.push({ type: 'delete', collection: ref.collection, id: ref.id }); },
    };
    const result = await callback(tx);
    try {
      await commit(operations, [...reads.values()]);
      return result;
    } catch (err) {
      if (err.code !== 'transaction/conflict' || attempt === 3) throw err;
    }
  }
}
export function onSnapshot(ref, callback, onError = console.error) {
  let alive = true;
  let running = false;
  async function refresh() {
    if (!alive || running || document.visibilityState === 'hidden') return;
    running = true;
    try { callback(ref?.id ? await getDoc(ref) : await getDocs(ref)); }
    catch (error) { if (alive) onError(error); }
    finally { running = false; }
  }
  void refresh();
  const interval = window.setInterval(refresh, 15000);
  window.addEventListener('focus', refresh);
  window.addEventListener('mindtrack:mysql-changed', refresh);
  return () => {
    alive = false;
    clearInterval(interval);
    window.removeEventListener('focus', refresh);
    window.removeEventListener('mindtrack:mysql-changed', refresh);
  };
}
