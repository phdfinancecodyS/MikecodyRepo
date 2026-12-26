import { ApiError, api, createQueue, el, holdToRecord, items, langName, time, uuid } from './common.js';

const T = {
  en: {
    from: 'From', original: 'Original', translated: 'Translation', listen: '🔊 Listen', stop: '■ Stop', gotIt: '✓ Got it',
    ask: '🎤 Hold to ask', talk: 'Talk now… let go to send', starting: 'Starting mic…',
    sentOk: 'Your foreman knows you got it.', saved: 'Saved on this phone. It will send when you have signal. Keep this page open.',
    yours: 'Your question', qSaved: 'Question saved. It will send when you have signal. Keep this page open.', qWork: 'Question sent. Translating…',
    qOk: 'Your foreman can see and hear this.', qAudio: 'Your foreman can listen to your recording.',
    short: 'Hold the button while you talk.', ready: 'Mic is ready. Hold the button and talk.', blocked: 'The microphone is blocked. Allow it in your phone settings, then try again.',
    unsupported: 'This browser cannot record. Open the link in Safari or Chrome.', noVoice: 'This phone has no English voice. Please read the message.',
    late: 'This link expired before your answer was sent. Call your foreman.', refused: 'That could not be sent. Please try again.', demo: 'DEMO: translations are samples only.',
  },
  es: {
    from: 'De', original: 'Original', translated: 'Traducción', listen: '🔊 Escuchar', stop: '■ Parar', gotIt: '✓ Entendido',
    ask: '🎤 Mantén para preguntar', talk: 'Habla ahora… suelta para enviar', starting: 'Abriendo micrófono…',
    sentOk: 'Tu jefe ya sabe que lo recibiste.', saved: 'Guardado en este teléfono. Se enviará cuando haya señal. Deja esta página abierta.',
    yours: 'Tu pregunta', qSaved: 'Pregunta guardada. Se enviará cuando haya señal. Deja esta página abierta.', qWork: 'Pregunta enviada. Traduciendo…',
    qOk: 'Tu jefe puede ver y escuchar esto.', qAudio: 'Tu jefe puede escuchar tu grabación.',
    short: 'Mantén presionado el botón mientras hablas.', ready: 'El micrófono está listo. Mantén presionado y habla.', blocked: 'El micrófono está bloqueado. Permítelo en los ajustes del teléfono e intenta otra vez.',
    unsupported: 'Este navegador no puede grabar. Abre el enlace en Safari o Chrome.', noVoice: 'Este teléfono no tiene voz en español. Por favor lee el mensaje.',
    late: 'El enlace venció antes de enviar tu respuesta. Llama a tu jefe.', refused: 'No se pudo enviar. Intenta otra vez.', demo: 'DEMO: las traducciones son solo ejemplos.',
  },
};

const app = document.getElementById('app'), toastBox = document.getElementById('toast');
const token = location.hash.slice(1);
// The token stays after the # so it never reaches server logs; requests carry it in a header.
const auth = { 'x-link-token': token };
const CACHE = `msg:${token}`;
addEventListener('hashchange', () => location.reload());

let msg = null, lang = null, pending = [], mp3 = null, player = null, problem = null;
const t = () => T[lang ?? 'en'];

let toastTimer;
function toast(s, ms = 6000) { toastBox.textContent = s; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastBox.textContent = ''; }, ms); }

// ---------- Saved copies: readable without signal, gone once the link expires ----------
for (const k of Object.keys(localStorage)) if (k.startsWith('msg:')) {
  try { if (JSON.parse(localStorage[k]).expiresAt <= Date.now()) localStorage.removeItem(k); } catch { localStorage.removeItem(k); }
}
const keep = () => { try { localStorage[CACHE] = JSON.stringify(msg); } catch {} };

const queue = createQueue({
  mine: (i) => i.token === token,
  send: (i) => i.kind === 'confirm' ? api('/api/w/confirm', { method: 'POST', headers: auth, json: { tappedAt: i.at } })
    : i.kind === 'lang' ? api('/api/w/lang', { method: 'POST', headers: auth, json: { lang: i.lang } })
      : api(`/api/w/questions/${i.id}`, { method: 'PUT', headers: { ...auth, 'content-type': i.mime, 'x-recorded-at': String(i.at) }, body: i.audio, timeout: 90_000 }),
  done: async (i) => {
    if (i.kind === 'confirm') msg.confirmedAt ??= i.at;
    if (i.kind === 'question') msg.questions = [...msg.questions.filter((q) => q.id !== i.id), { id: i.id, status: 'processing' }];
    keep();
    await items.del(i.id);
  },
  refused: async (i, e) => { await items.del(i.id); if (i.kind !== 'lang') toast(e.status === 410 ? t().late : t().refused, 15000); if (e.status === 410) expire(); },
  changed: refreshPending,
});
async function refreshPending() { pending = (await items.all()).filter((i) => i.token === token); render(); }

async function load() {
  try {
    msg = await api('/api/w/message', { headers: auth });
    lang = pending.findLast((i) => i.kind === 'lang')?.lang ?? msg.lang ?? lang;
    problem = null;
    keep();
  } catch (e) {
    if (e instanceof ApiError && e.status === 410) return expire();
    if (!msg) problem = 'offline';
  }
  render();
}
function expire() { localStorage.removeItem(CACHE); msg = null; problem = 'expired'; render(); }

// ---------- Listen ----------
const wording = (l) => (l === msg.sourceLang ? msg.original : msg.translation);
async function fetchVoice() {
  const want = lang;
  if (!want || mp3?.lang === want) return;
  try {
    const res = await api(`/api/w/speech?lang=${want}`, { headers: auth, raw: true });
    if (want === lang) mp3 = { lang: want, url: res.status === 200 ? URL.createObjectURL(await res.blob()) : null };
  } catch { /* the phone's own voice covers it */ }
}
function stopListening() { player?.stop(); player = null; render(); }
function listen() {
  if (player) return stopListening();
  if (mp3?.lang === lang && mp3.url) {
    const a = new Audio(mp3.url);
    a.onended = stopListening;
    a.play().catch(() => { player = null; phoneVoice(); });
    player = { stop: () => a.pause() };
  } else phoneVoice();
  render();
}
function phoneVoice() {
  const synth = window.speechSynthesis;
  const voices = synth?.getVoices() ?? [];
  const voice = voices.filter((v) => v.lang.toLowerCase().startsWith(lang))
    .sort((a, b) => /[-_](us|mx)/i.test(b.lang) - /[-_](us|mx)/i.test(a.lang))[0];
  // A Spanish message read by an English voice is worse than none.
  if (!synth || (voices.length && !voice)) return toast(t().noVoice);
  const u = new SpeechSynthesisUtterance(wording(lang));
  u.lang = voice?.lang ?? (lang === 'es' ? 'es-US' : 'en-US');
  if (voice) u.voice = voice;
  u.rate = 0.92;
  u.onend = () => { if (player?.u === u) stopListening(); };
  u.onerror = (e) => { if (player?.u !== u) return; stopListening(); if (!['canceled', 'interrupted'].includes(e.error)) toast(t().noVoice); };
  synth.cancel();
  player = { u, stop: () => synth.cancel() };
  synth.speak(u);
}
window.speechSynthesis?.getVoices(); // starts loading the voice list

// ---------- Screens ----------
async function chooseLang(l) {
  lang = l; mp3 = null;
  msg.lang = l; keep();
  document.documentElement.lang = l;
  for (const i of pending) if (i.kind === 'lang') await items.del(i.id);
  await queue.add({ id: uuid(), kind: 'lang', token, lang: l });
  fetchVoice();
}

let recState = 'idle';
const askBtn = el('button', { class: 'big rec', id: 'ask' });
holdToRecord(askBtn, {
  onState: (s) => { recState = s; if (s === 'starting' && player) stopListening(); paintAsk(); },
  onHint: (h) => toast(t()[h]),
  onDone: ({ audio, mime, at }) => queue.add({ id: uuid(), kind: 'question', token, audio, mime, at }),
});
function paintAsk() {
  askBtn.textContent = { idle: t().ask, starting: t().starting, recording: t().talk }[recState];
  askBtn.className = `big rec ${recState === 'recording' ? 'on' : recState}`;
}

function render() {
  if (recState !== 'idle' && askBtn.isConnected) return; // never move the button under a thumb
  if (!msg) {
    app.replaceChildren(el('main', {}, el('div', { class: 'fill' },
      problem === 'expired'
        ? [el('p', { class: 'said' }, 'This link has expired. Ask your foreman to send it again.'), el('p', { class: 'said' }, 'Este enlace ya venció. Pide a tu jefe que lo mande otra vez.')]
        : problem === 'offline'
          ? [el('p', { class: 'said' }, 'No signal. Trying again…'), el('p', { class: 'said' }, 'Sin señal. Intentando otra vez…')]
          : el('p', { class: 'said' }, '…'))));
    return;
  }
  if (!lang) {
    app.replaceChildren(
      el('main', {}, el('div', { class: 'fill' }, el('h1', {}, msg.company), el('p', { class: 'said' }, `${msg.workerName}`), el('p', {}, 'Choose your language', el('br'), 'Elige tu idioma'))),
      el('div', { class: 'dock' }, ['es', 'en'].map((l) => el('button', { class: 'big', lang: l, onclick: () => chooseLang(l) }, langName[l]))));
    return;
  }
  const s = t(), other = lang === 'en' ? 'es' : 'en';
  const label = (l) => `${langName[l]} · ${l === msg.sourceLang ? s.original : s.translated}`;
  const confirmWaiting = pending.some((i) => i.kind === 'confirm');
  const waitingQs = pending.filter((i) => i.kind === 'question');
  const scroll = app.querySelector('main')?.scrollTop ?? 0;
  const main = el('main', {},
    el('section', { class: 'card' },
      el('div', { class: 'row' }, el('p', { class: 'label' }, label(lang)), el('button', { onclick: listen, id: 'listen' }, player ? s.stop : s.listen)),
      el('p', { class: 'said', lang }, wording(lang)),
      el('p', { class: 'label' }, label(other)), el('p', { class: 'other', lang: other }, wording(other))),
    msg.demo && el('p', { class: 'note' }, s.demo),
    msg.questions.map((q) => el('section', { class: 'card' }, el('p', { class: 'label' }, s.yours),
      q.original && el('p', { class: 'other' }, q.original), q.translation && el('p', { class: 'soft' }, q.translation),
      el('p', { class: q.status === 'processing' ? 'soft' : 'ok' }, { processing: s.qWork, ready: s.qOk, failed: s.qAudio }[q.status]))),
    waitingQs.map(() => el('p', { class: 'note' }, s.qSaved)));
  paintAsk();
  app.replaceChildren(
    el('header', {}, el('div', {}, el('h1', {}, `${s.from}: ${msg.foreman}`), el('p', {}, `${msg.company} · ${time(msg.sentAt, lang)}`)),
      el('button', { lang: other, onclick: () => { if (player) stopListening(); chooseLang(other); } }, langName[other])),
    main,
    el('div', { class: 'dock' },
      confirmWaiting ? el('p', { class: 'note', id: 'confirm-waiting' }, `✓ ${s.saved}`)
        : msg.confirmedAt ? el('p', { class: 'ok', id: 'confirmed' }, `✓ ${s.sentOk}`)
          : el('button', { class: 'big go', id: 'got-it', onclick: () => queue.add({ id: uuid(), kind: 'confirm', token }) }, s.gotIt),
      askBtn));
  main.scrollTop = scroll;
}

try { const c = JSON.parse(localStorage[CACHE] ?? 'null'); if (c?.expiresAt > Date.now()) { msg = c; lang = c.lang; } } catch {}
await refreshPending();
await load();
if (lang) document.documentElement.lang = lang;
queue.drain();
fetchVoice();
setInterval(() => {
  if (msg && msg.expiresAt <= Date.now()) return expire();
  if (!document.hidden && (problem === 'offline' || msg?.questions.some((q) => q.status === 'processing'))) load();
}, 4000);
addEventListener('online', () => { load(); fetchVoice(); });
