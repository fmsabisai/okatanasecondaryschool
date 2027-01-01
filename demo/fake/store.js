/* One small database for the whole browser (or for node), shared by all windows of it. Only for tests, demo data and films. */
const KEY = 'fake-firebase';
const disk = globalThis.localStorage || (globalThis.localStorage = (() => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; })());
const empty = () => ({ docs: {}, rtdb: {}, accounts: {} });
let text = null; let cache = null; const listeners = new Set();
export const read = () => { const now = disk.getItem(KEY); if (now !== text || !cache) { text = now; cache = now ? JSON.parse(now) : empty(); } return cache; };
export const save = (data) => { cache = data; text = JSON.stringify(data); disk.setItem(KEY, text); queueMicrotask(() => listeners.forEach((f) => f())); };
export const onChange = (f) => { listeners.add(f); return () => listeners.delete(f); };
globalThis.addEventListener?.('storage', (e) => { if (e.key === KEY) listeners.forEach((f) => f()); });
export const reset = (data) => save(data || empty());
globalThis.__fake = { read, save, reset };
export const clock = { now: () => globalThis.__fakeNow ?? Date.now() };
export const newId = () => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; let s = ''; for (let i = 0; i < 20; i++) s += a[Math.floor((globalThis.__fakeRandom || Math.random)() * a.length)]; return s; };
