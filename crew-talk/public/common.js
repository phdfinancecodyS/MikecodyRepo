// Shared by the foreman and worker pages: on-phone storage, sending with retry, recording, text.

export const uuid = () => crypto.randomUUID?.() ??
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else if (k === 'value') n.value = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  return n;
}

// ---------- Saved items (survive closing the page) ----------
let dbp;
const open = () => dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('crew-talk', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function store(mode, fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction('items', mode);
    const req = fn(tx.objectStore('items'));
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
export const items = {
  all: async () => (await store('readonly', (s) => s.getAll())).sort((a, b) => a.at - b.at),
  put: (item) => store('readwrite', (s) => s.put(item)),
  del: (id) => store('readwrite', (s) => s.delete(id)),
};

// ---------- Network ----------
export class ApiError extends Error {
  constructor(status, code) { super(code); this.status = status; }
  /** No signal, busy, or server trouble: worth trying again later. */
  get retry() { return this.status === 0 || this.status >= 500 || [401, 408, 429].includes(this.status); }
}
export async function api(path, { method = 'GET', json, body, headers = {}, timeout = 20_000, raw } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: { ...(json && { 'content-type': 'application/json' }), ...headers },
      body: json ? JSON.stringify(json) : body,
      signal: AbortSignal.timeout?.(timeout),
    });
    if (res.ok) return raw ? res : await res.json();
  } catch { throw new ApiError(0, 'offline'); }
  throw new ApiError(res.status, (await res.json().catch(() => ({}))).error || 'try_again');
}

/**
 * Sends saved items one at a time, oldest first, until the server has them.
 * Items: { id, kind, at, state: 'waiting' | ... }. `send` returns when the server accepted it.
 */
export function createQueue({ mine, send, done, refused, changed }) {
  let busy = false, again = false;
  const pass = async () => {
    for (const item of (await items.all()).filter((i) => i.state === 'waiting' && mine(i))) {
      try { await done(item, await send(item)); }
      catch (e) {
        if (!(e instanceof ApiError)) throw e;
        if (e.status === 0) { await changed(e); return; }
        if (e.retry) { await changed(e); continue; }
        await refused(item, e);
      }
      await changed();
    }
  };
  async function drain() {
    if (busy) { again = true; return; }
    busy = true;
    try {
      do {
        again = false;
        // One tab sends at a time.
        if (navigator.locks) await navigator.locks.request('crew-talk-send', pass); else await pass();
      } while (again);
    } catch (e) { console.error(e); } finally { busy = false; }
  }
  addEventListener('online', drain);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) drain(); });
  setInterval(drain, 8000);
  return { drain, add: async (item) => { await items.put({ state: 'waiting', at: Date.now(), ...item }); await changed(); drain(); } };
}

// ---------- Hold to record ----------
const MAX_MS = 120_000, MIN_MS = 600;

/** onState: idle | starting | recording. onDone({ audio, mime }). onHint: ready | short | blocked | unsupported */
export function holdToRecord(button, { onState, onDone, onHint }) {
  let held = false, live = null, session = 0;

  async function start() {
    if (held) return;
    held = true;
    const mySession = ++session;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { held = false; return onHint('unsupported'); }
    onState('starting');
    let stream;
    const asked = Date.now();
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true } }); }
    catch { held = false; onState('idle'); return onHint('blocked'); }
    if (!held || mySession !== session) {
      // Let go before the mic opened, usually because the permission question popped up.
      stream.getTracks().forEach((t) => t.stop());
      if (mySession === session) { onState('idle'); onHint(Date.now() - asked > 1000 ? 'ready' : 'short'); }
      return;
    }
    const type = ['audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 32_000 });
    const chunks = [];
    const began = Date.now();
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      clearTimeout(timer);
      stream.getTracks().forEach((t) => t.stop());
      live = null; held = false;
      onState('idle');
      if (Date.now() - began < MIN_MS || !chunks.length) return onHint('short');
      const mime = rec.mimeType || chunks[0].type;
      onDone({ audio: await new Blob(chunks).arrayBuffer(), mime, at: began });
    };
    const timer = setTimeout(stop, MAX_MS);
    // An incoming call or lock screen ends the track: keep what was said so far.
    stream.getTracks()[0].onended = stop;
    rec.start(1000);
    live = rec;
    navigator.vibrate?.(40);
    onState('recording');
  }
  function stop() {
    held = false;
    if (live?.state === 'recording') live.stop();
  }

  button.addEventListener('pointerdown', (e) => { if (e.button) return; button.setPointerCapture(e.pointerId); start(); });
  for (const ev of ['pointerup', 'pointercancel']) button.addEventListener(ev, stop);
  button.addEventListener('keydown', (e) => { if ([' ', 'Enter'].includes(e.key)) { e.preventDefault(); if (!e.repeat) start(); } });
  button.addEventListener('keyup', (e) => { if ([' ', 'Enter'].includes(e.key)) stop(); });
  button.addEventListener('contextmenu', (e) => e.preventDefault());
}

export const time = (ms, lang) => new Date(ms).toLocaleString(lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const langName = { en: 'English', es: 'Español' };

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
