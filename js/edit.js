import { store } from './store.js';

/* 글 수정: 원래 답은 그대로 두고 고친 글만 따로 저장한다. 키는 msg:방-번호, al:방-번호:title|body|button */
const readJSON = (k, d) => { try { return JSON.parse(store.get(k) || '') || d; } catch { return d; } };

export const edits = {
  map: readJSON('edits', {}),
  save() { store.set('edits', Object.keys(this.map).length ? JSON.stringify(this.map) : ''); },
  set(k, v) { this.map[k] = v; this.save(); },
  del(k) { delete this.map[k]; this.save(); },
  get(k) { return Object.prototype.hasOwnProperty.call(this.map, k) ? this.map[k] : undefined; },
  clearPrefix(prefix) {
    const keys = Object.keys(this.map).filter((k) => k.split(':')[1] && k.split(':')[1].startsWith(prefix));
    keys.forEach((k) => delete this.map[k]);
    if (keys.length) this.save();
    return keys.length;
  },
  reset() { this.map = {}; this.save(); },
  replace(m) { this.map = m && typeof m === 'object' ? { ...m } : {}; this.save(); },
};

/* 사진: 프로필(av:이름)과 사진 메시지(img:방-번호). IndexedDB에 저장하고 못 쓰면 메모리에만 둔다 */
const DB = 'unread-one';
const ST = 'img';
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(ST);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
function tx(mode, fn) {
  return db().then((d) => new Promise((res, rej) => {
    const t = d.transaction(ST, mode);
    fn(t.objectStore(ST));
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  }));
}

export const imgs = {
  map: new Map(),
  async load() {
    try {
      await tx('readonly', (s) => {
        const req = s.openCursor();
        req.onsuccess = () => { const c = req.result; if (c) { this.map.set(c.key, c.value); c.continue(); } };
      });
    } catch { /* 저장소를 못 쓰면 비워 둔다 */ }
  },
  async put(key, url) {
    this.map.set(key, url);
    try { await tx('readwrite', (s) => s.put(url, key)); return true; } catch { return false; }
  },
  async del(key) {
    this.map.delete(key);
    try { await tx('readwrite', (s) => s.delete(key)); } catch { /* ignore */ }
  },
  async clearPrefix(prefix) {
    for (const k of [...this.map.keys()]) if (k.startsWith(prefix)) await this.del(k);
  },
  async clear() {
    this.map.clear();
    try { await tx('readwrite', (s) => s.clear()); } catch { /* ignore */ }
  },
};

export async function readImage(file, { max = 1080, square = false } = {}) {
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
    ctx.fillStyle = '#FFF';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
  }
  URL.revokeObjectURL(url);
  return c.toDataURL('image/jpeg', 0.86);
}
