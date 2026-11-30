const NS = 'unread-one:';

export const store = {
  get(k) { try { return localStorage.getItem(NS + k); } catch { return null; } },
  set(k, v) {
    try {
      if (v == null || v === '') localStorage.removeItem(NS + k);
      else localStorage.setItem(NS + k, v);
      return true;
    } catch { return false; }
  },
  session: {
    get(k) { try { return sessionStorage.getItem(NS + k); } catch { return null; } },
    set(k, v) { try { sessionStorage.setItem(NS + k, v); } catch { /* ignore */ } },
  },
};

const b64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (str) => {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const canZip = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function encode(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (canZip) return 'z' + b64(await pipe(raw, new CompressionStream('deflate-raw')));
  return 'j' + b64(raw);
}

export async function decode(str) {
  const kind = str[0];
  let bytes = unb64(str.slice(1));
  if (kind === 'z') {
    if (!canZip) throw new Error('unsupported');
    bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  } else if (kind !== 'j') throw new Error('bad');
  return JSON.parse(new TextDecoder().decode(bytes));
}
