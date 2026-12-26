import { ApiError, api, createQueue, el, holdToRecord, items, langName, time, uuid } from './common.js';

const T = {
  en: {
    log: 'Log', d1: '24 hours', d7: '7 days', d30: '30 days', d0: 'All', pdf: 'Save as PDF', making: 'Making PDF…', logEmpty: 'No messages here yet.', logOld: 'No signal. Showing the last saved log.',
    gotIt: 'Got it', received: 'received', notConfirmed: 'Not confirmed', smsQueued: 'text is on its way', smsFailed: 'text failed', retry: 'Text again', expired: 'link expired',
    question: 'asks', qWork: 'Question received. Translating…', qAudio: 'Could not turn this into text. Listen to it.', play: '▶ Play', reply: 'Reply', playFail: 'Could not play it. Check your signal.',
    talk: 'Talk', crew: 'Crew', hold: 'Hold to talk', starting: 'Starting mic…', recording: 'Talk now… let go when done',
    name: 'Your name', passcode: 'Passcode', signIn: 'Sign in', signOut: 'Sign out', wrong_passcode: 'Wrong passcode.', too_many: 'Too many tries. Wait a few minutes.', need_name: 'Enter a name.',
    offline: 'No signal. Try again in a moment.', other: 'Something went wrong. Try again.',
    demo: 'DEMO: every recording gives the same sample text.', testing: 'TEST MODE: no real texts are sent.',
    waiting: 'Recording saved. Waiting for signal to translate it.', working: 'Turning speech into text…', trouble: 'Recording saved. The translator is not answering; trying again.',
    noSpeech: 'No words were heard. Delete it and try again.', review: 'Review and send', del: 'Delete', sure: 'Tap again to delete',
    outbox: 'Saved. It will send when you have signal.', refusedMsg: 'Not sent. A worker you picked was removed. Open it and pick again.', open: 'Open',
    original: 'Original', translated: 'Translation', edit: 'Tap the text to fix it.', updating: 'Updating translation…', noUpdate: 'Translation not updated yet. Waiting for signal.',
    who: 'Who gets this?', everyone: 'Everyone', send: 'Send to', pickFirst: 'Pick workers', back: 'Back', noCrew: 'Add your workers first.', addCrew: 'Add workers',
    queued: 'On its way to', sent: 'Sent to', openAs: 'Open as', done: 'New message',
    add: 'Add worker', wName: 'Worker name', phone: 'Cell phone', bad_phone: 'Check the phone number.', phone_taken: 'That phone is already on your crew.', remove: 'Remove', removeSure: 'Tap to confirm', notYet: 'No language picked yet',
    short: 'Hold the button while you talk.', ready: 'Mic is ready. Hold the button and talk.', blocked: 'The microphone is blocked. Allow it in your phone settings.', unsupported: 'This browser cannot record. Use Safari or Chrome.',
  },
  es: {
    log: 'Registro', d1: '24 horas', d7: '7 días', d30: '30 días', d0: 'Todo', pdf: 'Guardar PDF', making: 'Creando PDF…', logEmpty: 'Aún no hay mensajes.', logOld: 'Sin señal. Se muestra el último registro guardado.',
    gotIt: 'Entendido', received: 'recibido', notConfirmed: 'Sin confirmar', smsQueued: 'texto en camino', smsFailed: 'texto falló', retry: 'Enviar otra vez', expired: 'enlace vencido',
    question: 'pregunta', qWork: 'Pregunta recibida. Traduciendo…', qAudio: 'No se pudo pasar a texto. Escúchala.', play: '▶ Oír', reply: 'Responder', playFail: 'No se pudo oír. Revisa tu señal.',
    talk: 'Hablar', crew: 'Equipo', hold: 'Mantén presionado para hablar', starting: 'Abriendo micrófono…', recording: 'Habla ahora… suelta al terminar',
    name: 'Tu nombre', passcode: 'Clave', signIn: 'Entrar', signOut: 'Salir', wrong_passcode: 'Clave incorrecta.', too_many: 'Demasiados intentos. Espera unos minutos.', need_name: 'Escribe un nombre.',
    offline: 'Sin señal. Intenta en un momento.', other: 'Algo salió mal. Intenta otra vez.',
    demo: 'DEMO: cada grabación da el mismo texto de ejemplo.', testing: 'MODO DE PRUEBA: no se envían textos reales.',
    waiting: 'Grabación guardada. Esperando señal para traducirla.', working: 'Convirtiendo voz a texto…', trouble: 'Grabación guardada. El traductor no responde; intentando otra vez.',
    noSpeech: 'No se oyeron palabras. Bórrala e intenta otra vez.', review: 'Revisar y enviar', del: 'Borrar', sure: 'Toca otra vez para borrar',
    outbox: 'Guardado. Se enviará cuando haya señal.', refusedMsg: 'No se envió. Quitaron a un trabajador elegido. Ábrelo y elige otra vez.', open: 'Abrir',
    original: 'Original', translated: 'Traducción', edit: 'Toca el texto para corregirlo.', updating: 'Actualizando traducción…', noUpdate: 'Traducción sin actualizar. Esperando señal.',
    who: '¿Quién lo recibe?', everyone: 'Todos', send: 'Enviar a', pickFirst: 'Elige trabajadores', back: 'Atrás', noCrew: 'Primero agrega a tus trabajadores.', addCrew: 'Agregar trabajadores',
    queued: 'En camino a', sent: 'Enviado a', openAs: 'Abrir como', done: 'Mensaje nuevo',
    add: 'Agregar trabajador', wName: 'Nombre', phone: 'Celular', bad_phone: 'Revisa el número de teléfono.', phone_taken: 'Ese teléfono ya está en tu equipo.', remove: 'Quitar', removeSure: 'Toca para confirmar', notYet: 'Aún no elige idioma',
    short: 'Mantén presionado el botón mientras hablas.', ready: 'El micrófono está listo. Mantén presionado y habla.', blocked: 'El micrófono está bloqueado. Permítelo en los ajustes.', unsupported: 'Este navegador no puede grabar. Usa Safari o Chrome.',
  },
};

const app = document.getElementById('app'), toastBox = document.getElementById('toast');
let ui = localStorage.ui ?? (navigator.language.startsWith('es') ? 'es' : 'en');
const t = () => T[ui];
const saved = (k) => { try { return JSON.parse(localStorage[k] ?? 'null'); } catch { return null; } };

let me = saved('me'), crew = saved('crew') ?? [], mine = [], screen = me ? 'talk' : 'login';
let draft = null, sentResult = null, netError = null;
let log = saved('log') ?? [], days = 7, logStale = false, replyTo = null;

let toastTimer;
function toast(s, ms = 6000) { toastBox.textContent = s; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastBox.textContent = ''; }, ms); }
const explain = (e) => t()[e.message] ?? t().other;

// Item kinds: 'recording' (waiting -> ready | refused) and 'message' (waiting -> refused, deleted once sent)
const queue = createQueue({
  mine: (i) => !!me && ['recording', 'message'].includes(i.kind),
  send: (i) => i.kind === 'recording'
    ? api('/api/transcribe', { method: 'POST', headers: { 'content-type': i.mime }, body: i.audio, timeout: 100_000 })
    : api('/api/messages', { method: 'POST', json: { id: i.id, sourceLang: i.sourceLang, original: i.original, translation: i.translation, workerIds: i.workerIds } }),
  done: async (i, out) => {
    netError = null;
    if (i.kind === 'message') {
      await items.del(i.id);
      if (screen === 'sent' && sentResult.id === i.id) sentResult = { ...sentResult, ...out, ok: true };
      else toast(`✓ ${t().sent} ${out.recipients.map((r) => r.name).join(', ')}`);
      return;
    }
    const still = (await items.all()).some((x) => x.id === i.id); // deleted while it was uploading
    if (!still) return;
    const ready = { id: i.id, kind: 'recording', at: i.at, state: 'ready', ...out, workerIds: i.workerIds ?? [] };
    await items.put(ready);
    if (screen === 'talk' && recState === 'idle') openDraft(ready);
  },
  refused: async (i, e) => {
    if (!(await items.all()).some((x) => x.id === i.id)) return;
    await items.put({ ...i, state: 'refused', why: e.message });
    if (screen === 'sent' && sentResult.id === i.id) go('talk');
    loadCrew();
  },
  changed: async (e) => {
    if (e?.status === 401) return signedOut();
    if (e) netError = e;
    await refresh();
  },
});
async function refresh() { mine = (await items.all()).filter((i) => ['recording', 'message'].includes(i.kind)); if (['talk', 'sent'].includes(screen)) render(); }

function signedOut() { me = null; for (const k of ['me', 'crew', 'log']) delete localStorage[k]; crew = []; log = []; screen = 'login'; render(); }
async function loadCrew() {
  try { crew = await api('/api/workers'); localStorage.crew = JSON.stringify(crew); if (['crew', 'review'].includes(screen) && !typing()) render(); }
  catch (e) { if (e.status === 401) signedOut(); }
}
const typing = () => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
function go(s) { toastBox.textContent = ''; screen = s; render(); app.querySelector('main')?.scrollTo(0, 0); }

// ---------- Talk ----------
let recState = 'idle';
const recBtn = el('button', { class: 'rec round', id: 'record' });
holdToRecord(recBtn, {
  onState: (s) => { recState = s; paintRec(); if (s === 'idle') render(); },
  onHint: (h) => toast(t()[h]),
  onDone: ({ audio, mime, at }) => { netError = null; queue.add({ id: uuid(), kind: 'recording', audio, mime, at, workerIds: replyTo ? [replyTo.workerId] : [] }); replyTo = null; },
});
function paintRec() {
  recBtn.textContent = { idle: t().hold, starting: t().starting, recording: t().recording }[recState];
  recBtn.className = `rec round ${recState === 'recording' ? 'on' : recState}`;
}

function twoTap(label, sure, action, cls = 'plain') {
  let armed = false;
  const b = el('button', { class: cls, onclick: () => { if (armed) return action(); armed = true; b.textContent = sure; setTimeout(() => { armed = false; b.textContent = label; }, 3000); } }, label);
  return b;
}
const discard = (i) => twoTap(t().del, t().sure, async () => { await items.del(i.id); if (draft?.id === i.id) draft = null; go('talk'); refresh(); });

function talkScreen() {
  const s = t();
  const cards = mine.map((i) => {
    if (i.kind === 'message' && i.state === 'waiting') return el('section', { class: 'card' }, el('p', { class: 'other' }, i.original), el('p', { class: 'note' }, s.outbox));
    if (i.kind === 'message') return el('section', { class: 'card' }, el('p', { class: 'other' }, i.original), el('p', { class: 'bad' }, i.why === 'worker_gone' ? s.refusedMsg : s.other),
      el('div', { class: 'row' }, discard(i), el('button', { onclick: () => openDraft({ ...i, kind: 'recording', state: 'ready', workerIds: i.workerIds.filter((id) => crew.some((w) => w.id === id)) }) }, s.open)));
    if (i.state === 'ready') return el('section', { class: 'card' }, el('p', { class: 'other' }, i.original), el('div', { class: 'row' }, discard(i), el('button', { class: 'go', onclick: () => openDraft(i) }, s.review)));
    if (i.state === 'refused') return el('section', { class: 'card' }, el('p', { class: 'bad' }, s.noSpeech), el('div', { class: 'row' }, el('span', { class: 'soft' }, time(i.at, ui)), discard(i)));
    return el('section', { class: 'card' }, el('p', {}, !netError && navigator.onLine ? s.working : netError?.status > 0 ? s.trouble : s.waiting),
      el('div', { class: 'row' }, el('span', { class: 'soft' }, time(i.at, ui)), discard(i)));
  });
  paintRec();
  return [el('main', {}, notices(), replyTo && el('section', { class: 'card row' }, el('h2', {}, `${s.reply}: ${replyTo.name}`), el('button', { class: 'plain', onclick: () => { replyTo = null; render(); } }, s.back)), cards), el('div', { class: 'talkdock' }, recBtn), tabs()];
}
const notices = () => (me?.demo || me?.testTexting) && el('p', { class: 'note' }, [me.testTexting && t().testing, me.demo && t().demo].filter(Boolean).join(' '));

// ---------- Review ----------
let retimer;
function openDraft(i) { draft = { ...i, workerIds: [...(i.workerIds ?? [])], stale: i.stale ?? false }; go('review'); loadCrew(); if (draft.stale) retranslate(draft); }
const saveDraft = (d) => items.put({ ...d, state: 'ready' });

async function retranslate(d) {
  clearTimeout(retimer);
  const asked = d.original;
  try {
    const out = await api('/api/translate', { method: 'POST', json: { text: asked }, timeout: 60_000 });
    if (d.original !== asked || draft !== d) return; // changed again meanwhile
    Object.assign(d, out, { stale: false, stuck: false });
    await saveDraft(d);
  } catch (e) {
    if (draft !== d || d.original !== asked) return;
    if (e.status === 401) return signedOut();
    d.stuck = true;
    retimer = setTimeout(() => { if (draft === d && d.stale && d.original.trim()) retranslate(d); }, 5000);
  }
  if (screen === 'review') paintReview();
}
let paintReview = () => {};

function reviewScreen() {
  const s = t(), d = draft;
  const other = () => (d.sourceLang === 'en' ? 'es' : 'en');
  const oLabel = el('span', { class: 'label' }), tLabel = el('span', { class: 'label' }), status = el('p', { class: 'soft' });
  const oBox = el('textarea', { id: 'original', maxlength: 2000, value: d.original, oninput: () => {
    d.original = oBox.value; d.stale = true; d.stuck = false; saveDraft(d); paintReview();
    clearTimeout(retimer); if (d.original.trim()) retimer = setTimeout(() => retranslate(d), 900);
  } });
  const tBox = el('textarea', { id: 'translation', maxlength: 4000, value: d.translation, oninput: () => { d.translation = tBox.value; saveDraft(d); paintReview(); } });
  const sendBtn = el('button', { class: 'big go', id: 'send', onclick: async () => {
    sendBtn.disabled = true;
    const workerIds = d.workerIds, names = crew.filter((w) => workerIds.includes(w.id)).map((w) => w.name);
    sentResult = { id: d.id, names, ok: false };
    draft = null; screen = 'sent';
    // Same id as the recording, so the message replaces it in one step and can never go out twice.
    await queue.add({ id: d.id, kind: 'message', at: d.at, state: 'waiting', sourceLang: d.sourceLang, original: d.original.trim(), translation: d.translation.trim(), workerIds });
  } });
  const all = crew.length > 1 && el('button', { class: 'pick', onclick: () => { d.workerIds = d.workerIds.length === crew.length ? [] : crew.map((w) => w.id); saveDraft(d); paintReview(); } }, s.everyone);
  const picks = crew.map((w) => el('button', { class: 'pick', onclick: () => {
    d.workerIds = d.workerIds.includes(w.id) ? d.workerIds.filter((x) => x !== w.id) : [...d.workerIds, w.id]; saveDraft(d); paintReview();
  } }, w.name));
  d.workerIds = d.workerIds.filter((id) => crew.some((w) => w.id === id));

  paintReview = () => {
    oLabel.textContent = `${langName[d.sourceLang]} · ${s.original}`; tLabel.textContent = `${langName[other()]} · ${s.translated}`;
    oBox.lang = d.sourceLang; tBox.lang = other();
    if (tBox.value !== d.translation) tBox.value = d.translation;
    tBox.disabled = d.stale; tBox.classList.toggle('stale', d.stale);
    status.textContent = !d.stale ? s.edit : d.stuck ? s.noUpdate : s.updating;
    if (all) all.setAttribute('aria-pressed', d.workerIds.length === crew.length);
    picks.forEach((b, n) => b.setAttribute('aria-pressed', d.workerIds.includes(crew[n].id)));
    const n = d.workerIds.length;
    sendBtn.textContent = n ? `${s.send} ${n === 1 ? crew.find((w) => w.id === d.workerIds[0]).name : n}` : s.pickFirst;
    sendBtn.disabled = !n || d.stale || !d.original.trim() || !d.translation.trim();
  };
  paintReview();
  return [
    el('header', {}, el('h1', {}, s.review), el('button', { onclick: () => { draft = null; go('talk'); refresh(); } }, s.back)),
    el('main', {}, notices(), el('div', { class: 'pair' }, el('label', {}, oLabel, oBox), el('label', {}, tLabel, tBox), status),
      el('h2', {}, s.who), crew.length ? [all, picks] : el('p', { class: 'soft' }, s.noCrew), discard(d)),
    el('div', { class: 'dock' }, crew.length ? sendBtn : el('button', { class: 'big', onclick: () => go('crew') }, s.addCrew)),
  ];
}

function sentScreen() {
  const s = t(), r = sentResult;
  return [
    el('main', {}, el('div', { class: 'fill' },
      el('p', { class: 'said', id: 'sent-status' }, `${r.ok ? `✓ ${s.sent}` : `${s.queued}`} ${r.names.join(', ')}`),
      !r.ok && el('p', { class: 'note' }, s.outbox),
      r.ok && me?.testTexting && [el('p', { class: 'note' }, s.testing), r.recipients.filter((x) => x.testLink).map((x) => el('a', { class: 'btn', href: x.testLink, target: '_blank', rel: 'noopener' }, `${s.openAs} ${x.name}`))])),
    el('div', { class: 'dock' }, el('button', { class: 'big', onclick: () => { go('talk'); refresh(); } }, s.done)),
  ];
}

// ---------- Log ----------
// Things the foreman must notice: new questions and texts that failed.
const alertsIn = (l) => l.flatMap((m) => m.recipients.flatMap((r) => [...r.questions.filter((q) => q.status !== 'processing').map((q) => q.id), ...(r.sms === 'failed' ? [`text:${r.id}`] : [])]));
const seen = () => new Set(saved('seen') ?? []);
const unseen = () => { const s = seen(); return alertsIn(log).filter((id) => !s.has(id)); };

async function loadLog() {
  if (!me) return;
  const asked = days;
  try {
    const fresh = await api(`/api/log?days=${asked}`);
    if (asked !== days) return;
    const before = JSON.stringify([log, logStale, unseen()]);
    log = fresh; logStale = false;
    try { localStorage.log = JSON.stringify(log.slice(0, 100)); } catch {}
    if (screen === 'log' && !document.hidden) localStorage.seen = JSON.stringify([...new Set([...seen(), ...alertsIn(log)])].slice(-1000));
    if (JSON.stringify([log, logStale, unseen()]) === before) return;
  } catch (e) { if (e.status === 401) return signedOut(); if (logStale) return; logStale = true; }
  if (['log', 'talk'].includes(screen)) render();
}
setInterval(() => { if (!document.hidden) loadLog(); }, 10_000);

let playing = null;
async function play(id) {
  playing?.pause();
  try { playing = new Audio(`/api/questions/${id}/audio`); await playing.play(); } catch { toast(t().playFail); }
}
async function savePdf(btn) {
  btn.disabled = true; btn.textContent = t().making;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const blob = await (await api(`/api/log.pdf?days=${days}&lang=${ui}&tz=${encodeURIComponent(tz)}`, { raw: true, timeout: 60_000 })).blob();
    const file = new File([blob], `message-log-${new Date().toLocaleDateString('sv-SE')}.pdf`, { type: 'application/pdf' });
    const download = () => { const a = el('a', { href: URL.createObjectURL(blob), download: file.name }); document.body.append(a); a.click(); a.remove(); };
    // On phones, the share sheet can save, print or email it.
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') download(); });
    else download();
  } catch (e) { toast(explain(e)); }
  btn.disabled = false; btn.textContent = t().pdf;
}

function logScreen() {
  const s = t();
  const both = (m, big) => { const o = m.sourceLang === 'en' ? 'es' : 'en'; return el('div', { class: 'two' },
    el('div', {}, el('p', { class: 'label' }, `${langName[m.sourceLang]} · ${s.original}`), el('p', { class: big, lang: m.sourceLang }, m.original)),
    el('div', {}, el('p', { class: 'label' }, `${langName[o]} · ${s.translated}`), el('p', { class: big, lang: o }, m.translation))); };
  const person = (r) => [
    r.confirmedAt
      ? el('p', { class: 'ok' }, `✓ ${r.name}: ${s.gotIt}, ${time(r.confirmedAt, ui)}${r.confirmReceivedAt - r.confirmedAt > 120_000 ? ` (${s.received} ${time(r.confirmReceivedAt, ui)})` : ''}`)
      : el('p', { class: 'bad' }, `${r.name}: ${s.notConfirmed}${r.sms === 'queued' ? `, ${s.smsQueued}` : r.sms === 'failed' ? `, ${s.smsFailed}` : r.expiresAt < Date.now() ? `, ${s.expired}` : ''}`),
    r.sms === 'failed' && r.expiresAt > Date.now() && el('button', { onclick: async () => { try { await api(`/api/recipients/${r.id}/retry`, { method: 'POST' }); loadLog(); } catch (e) { toast(explain(e)); } } }, `${s.retry}: ${r.name}`),
    r.testLink && r.expiresAt > Date.now() && el('a', { class: 'btn', href: r.testLink, target: '_blank', rel: 'noopener' }, `${s.openAs} ${r.name}`),
    r.questions.map((q) => el('div', { class: 'question' }, el('p', { class: 'label' }, `${r.name} ${s.question} · ${time(q.askedAt, ui)}`),
      q.status === 'ready' ? both(q, 'other') : el('p', {}, q.status === 'failed' ? s.qAudio : s.qWork),
      el('div', { class: 'row' }, el('button', { onclick: () => play(q.id) }, s.play),
        crew.some((w) => w.id === r.workerId) && el('button', { onclick: () => { replyTo = r; go('talk'); } }, s.reply)))),
  ];
  const pdf = el('button', { class: 'big', id: 'pdf', onclick: () => savePdf(pdf) }, s.pdf);
  return [el('main', {}, logStale && el('p', { class: 'note' }, s.logOld),
    el('div', { class: 'days' }, [1, 7, 30, 0].map((d) => el('button', { 'aria-pressed': String(d === days), onclick: () => { days = d; render(); loadLog(); } }, s[`d${d}`]))),
    log.length ? log.map((m) => el('section', { class: 'card' }, el('p', { class: 'label' }, `${time(m.sentAt, ui)} · ${m.foreman}`), both(m, 'other'), m.recipients.map(person))) : el('p', { class: 'soft' }, s.logEmpty)),
  el('div', { class: 'dock' }, pdf), tabs()];
}

// ---------- Crew ----------
function crewScreen() {
  const s = t();
  const name = el('input', { autocomplete: 'off', maxlength: 60, required: true, id: 'w-name' }), phone = el('input', { type: 'tel', autocomplete: 'off', required: true, id: 'w-phone' });
  return [el('main', {}, el('div', { class: 'row' }, el('h1', {}, s.crew), el('button', { class: 'plain', onclick: async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); signedOut(); } }, s.signOut)),
    crew.map((w) => el('section', { class: 'card row' }, el('div', {}, el('h2', {}, w.name), el('p', { class: 'soft' }, `${w.phone} · ${langName[w.lang] ?? s.notYet}`)),
      twoTap(s.remove, s.removeSure, async () => { try { await api(`/api/workers/${w.id}`, { method: 'DELETE' }); await loadCrew(); go('crew'); } catch (e) { toast(explain(e)); } }))),
    el('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault();
      try { await api('/api/workers', { method: 'POST', json: { name: name.value, phone: phone.value } }); document.activeElement?.blur(); await loadCrew(); go('crew'); }
      catch (err) { if (err.status === 401) return signedOut(); toast(explain(err)); }
    } }, el('label', {}, s.wName, name), el('label', {}, s.phone, phone), el('button', { class: 'big go' }, s.add))), tabs()];
}

// ---------- Sign in ----------
function loginScreen() {
  const s = t();
  const name = el('input', { id: 'name', autocomplete: 'name', required: true, maxlength: 60, value: localStorage.name ?? '' });
  const pass = el('input', { id: 'passcode', type: 'password', autocomplete: 'current-password', required: true });
  return [langHeader(), el('main', {}, el('form', { class: 'fill', onsubmit: async (e) => {
    e.preventDefault();
    try {
      await api('/api/login', { method: 'POST', json: { name: name.value, passcode: pass.value } });
      localStorage.name = name.value;
      await loadMe(); await loadCrew(); go('talk'); loadLog(); refresh(); queue.drain();
    } catch (err) { toast(explain(err)); }
  } }, el('label', {}, s.name, name), el('label', {}, s.passcode, pass), el('button', { class: 'big go' }, s.signIn)))];
}
async function loadMe() { me = await api('/api/me'); localStorage.me = JSON.stringify(me); }

const langHeader = () => el('header', {}, el('div', {}, el('h1', {}, me?.company ?? 'Crew Talk'), me && el('p', {}, me.name)),
  el('button', { onclick: () => { ui = ui === 'en' ? 'es' : 'en'; localStorage.ui = ui; render(); } }, langName[ui === 'en' ? 'es' : 'en']));
const tabs = () => { const n = unseen().length; return el('nav', {}, ['talk', 'log', 'crew'].map((k) => el('button', { 'aria-current': screen === k && 'page', id: `tab-${k}`,
  onclick: () => { replyTo = null; go(k); if (k === 'crew') loadCrew(); if (k === 'log') loadLog(); } }, t()[k], k === 'log' && n > 0 && el('span', { class: 'dot' }, String(n))))); };

function render() {
  if (recState !== 'idle' && recBtn.isConnected) return; // never move the button under a thumb
  document.documentElement.lang = ui;
  const scroll = app.querySelector('main')?.scrollTop ?? 0;
  const parts = { login: loginScreen, talk: talkScreen, review: reviewScreen, sent: sentScreen, crew: crewScreen, log: logScreen }[screen]();
  app.replaceChildren(...(['talk', 'crew', 'log'].includes(screen) ? [langHeader()] : []), ...parts);
  app.querySelector('main').scrollTop = scroll;
}

render();
await refresh();
if (me) {
  loadMe().then(() => { if (screen === 'talk') render(); }).catch((e) => { if (e.status === 401) signedOut(); });
  loadCrew(); loadLog();
  queue.drain();
}
addEventListener('online', () => { netError = null; if (draft?.stale) retranslate(draft); refresh(); });
addEventListener('offline', () => { netError = new ApiError(0, 'offline'); refresh(); });
navigator.storage?.persist?.();
