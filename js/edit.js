import { store } from './store.js?v=20261130c';

const DB = 'unread-one';
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 2);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('img')) d.createObjectStore('img');
        if (!d.objectStoreNames.contains('rec')) d.createObjectStore('rec', { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
function tx(st, mode, fn) {
  return db().then((d) => new Promise((res, rej) => {
    const t = d.transaction(st, mode);
    const out = fn(t.objectStore(st));
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = () => rej(t.error);
  }));
}
function each(st, fn) {
  return tx(st, 'readonly', (s) => {
    const req = s.openCursor();
    req.onsuccess = () => { const c = req.result; if (c) { fn(c.key, c.value); c.continue(); } };
  });
}

export const records = {
  async all() {
    const out = [];
    try { await each('rec', (k, v) => out.push(v)); this.blocked = false; } catch { this.blocked = true; }
    return out.sort((a, b) => b.updated - a.updated);
  },
  async get(id) { try { return await tx('rec', 'readonly', (s) => s.get(id)); } catch { return null; } },
  async put(rec) { try { await tx('rec', 'readwrite', (s) => s.put(rec)); return true; } catch { return false; } },
  async del(id) {
    try {
      await tx('rec', 'readwrite', (s) => s.delete(id));
      const keys = [];
      await each('img', (k) => { if (String(k).startsWith(id + '|')) keys.push(k); });
      await tx('img', 'readwrite', (s) => keys.forEach((k) => s.delete(k)));
    } catch {}
  },
  newId: () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
};

export const edits = {
  map: {},
  onSave: null,
  save() { if (this.onSave) this.onSave(); },
  set(k, v) { this.map[k] = v; this.save(); },
  get(k) { return Object.prototype.hasOwnProperty.call(this.map, k) ? this.map[k] : undefined; },
  clearPrefix(prefix) {
    const keys = Object.keys(this.map).filter((k) => k.split(':')[1] && k.split(':')[1].startsWith(prefix));
    keys.forEach((k) => delete this.map[k]);
    if (keys.length) this.save();
    return keys.length;
  },
  reset() { this.map = {}; this.save(); },
  replace(m) { this.map = m && typeof m === 'object' ? { ...m } : {}; },
};

export const imgs = {
  map: new Map(),
  rid: '',
  async use(rid) {
    this.rid = rid || '';
    this.map = new Map();
    if (!rid) return;
    try { await each('img', (k, v) => { const s = String(k); if (s.startsWith(rid + '|')) this.map.set(s.slice(rid.length + 1), v); }); } catch {}
  },
  async put(key, url) {
    this.map.set(key, url);
    if (!this.rid) return false;
    try { await tx('img', 'readwrite', (s) => s.put(url, `${this.rid}|${key}`)); return true; } catch { return false; }
  },
  async del(key) {
    this.map.delete(key);
    if (!this.rid) return;
    try { await tx('img', 'readwrite', (s) => s.delete(`${this.rid}|${key}`)); } catch {}
  },
  async clearPrefix(prefix) {
    for (const k of [...this.map.keys()]) if (k.startsWith(prefix)) await this.del(k);
  },
};

export async function migrate(kinds) {
  const raw = {};
  for (const k of kinds) { const v = store.get('raw:' + k); if (v) raw[k] = v; }
  let ed = {};
  try { ed = JSON.parse(store.get('edits') || '{}') || {}; } catch { ed = {}; }
  if (!Object.keys(raw).length) return null;
  const now = Date.now();
  const rec = { id: records.newId(), created: now, updated: now, raw, edits: ed };
  if (!(await records.put(rec))) return null;
  try {
    const old = [];
    await each('img', (k, v) => { if (!String(k).includes('|')) old.push([k, v]); });
    await tx('img', 'readwrite', (s) => old.forEach(([k, v]) => { s.put(v, `${rec.id}|${k}`); s.delete(k); }));
  } catch {}
  for (const k of kinds) store.set('raw:' + k, '');
  store.set('edits', '');
  return rec;
}

export async function readImage(file, { max = 1080, square = false, png = false } = {}) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); return null; }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  if (square) {
    const s = Math.min(w, h);
    c.width = c.height = Math.min(max, s);
    ctx.fillStyle = '#FFF';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, c.width, c.height);
  } else {
    const k = Math.min(1, max / Math.max(w, h));
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    if (!png) { ctx.fillStyle = '#FFF'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0, c.width, c.height);
  }
  URL.revokeObjectURL(url);
  return png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.86);
}
