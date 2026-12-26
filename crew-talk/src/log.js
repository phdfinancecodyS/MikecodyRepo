import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';

const font = (f) => createRequire(import.meta.url).resolve(`dejavu-fonts-ttf/ttf/${f}.ttf`);

/** Every message, newest first. `days` 0 means everything. */
export function readLog(db, days) {
  const since = days ? Date.now() - days * 24 * 3600_000 : 0;
  const messages = db.prepare(`SELECT id, foreman, source_lang AS sourceLang, original, translation, created_at AS sentAt
    FROM messages WHERE created_at >= ? ORDER BY created_at DESC`).all(since);
  const recipients = db.prepare(`SELECT id, worker_id AS workerId, worker_name AS name, sms_status AS sms, expires_at AS expiresAt,
    confirmed_tapped_at AS confirmedAt, confirmed_at AS confirmReceivedAt FROM recipients WHERE message_id=? ORDER BY worker_name COLLATE NOCASE`);
  const questions = db.prepare(`SELECT id, status, source_lang AS sourceLang, original, translation, recorded_at AS askedAt
    FROM questions WHERE recipient_id=? ORDER BY recorded_at`);
  return messages.map((m) => ({ ...m, recipients: recipients.all(m.id).map((r) => ({ ...r, questions: questions.all(r.id) })) }));
}

const L = {
  en: {
    title: 'Message log', made: 'Made', times: 'Times are', all: 'All messages', last: (n) => (n === 1 ? 'Last 24 hours' : `Last ${n} days`), none: 'No messages.',
    from: 'From', original: 'Original', translation: 'Translation', confirmed: 'Got it', received: 'received', not: 'Not confirmed',
    queued: 'text waiting to send', failed: 'text failed', question: 'Question', audio: 'Recording only, no text', page: (a, b) => `Page ${a} of ${b}`,
  },
  es: {
    title: 'Registro de mensajes', made: 'Creado', times: 'Horario', all: 'Todos los mensajes', last: (n) => (n === 1 ? 'Últimas 24 horas' : `Últimos ${n} días`), none: 'No hay mensajes.',
    from: 'De', original: 'Original', translation: 'Traducción', confirmed: 'Entendido', received: 'recibido', not: 'Sin confirmar',
    queued: 'texto por enviar', failed: 'texto falló', question: 'Pregunta', audio: 'Solo grabación, sin texto', page: (a, b) => `Página ${a} de ${b}`,
  },
};
const LANG = { en: 'English', es: 'Español' };

/** Writes the log as a PDF, with each original beside its translation. */
export function writePdf(out, { company, log, days, tz, lang, testTexting }) {
  const s = L[lang];
  const doc = new PDFDocument({ size: 'LETTER', margin: 48, bufferPages: true, info: { Title: `${company} - ${s.title}` } });
  doc.registerFont('body', font('DejaVuSans')).registerFont('bold', font('DejaVuSans-Bold'));
  doc.pipe(out);
  const left = 48, width = doc.page.width - 96, gap = 18, col = (width - gap) / 2;
  const bottom = () => doc.page.height - 64;
  const when = (ms) => new Date(ms).toLocaleString(lang === 'es' ? 'es-US' : 'en-US',
    { timeZone: tz, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }).replace(/\u202f/g, ' ');
  const room = (h) => { if (doc.y + h > bottom()) doc.addPage(); };
  const line = (str, { size = 9.5, bold = false, color = '#17202a', x = left, w = width } = {}) => {
    doc.font(bold ? 'bold' : 'body').fontSize(size).fillColor(color);
    room(Math.min(doc.heightOfString(str, { width: w }), 200));
    doc.text(str, x, doc.y, { width: w });
  };
  /** Two columns. A pair too tall for one page continues on the next, still side by side. */
  const pair = (a, b, size) => {
    doc.font('body').fontSize(size);
    const tall = (str) => doc.heightOfString(str, { width: col });
    const take = (str, h) => {
      if (tall(str) <= h) return [str, ''];
      let lo = 0, hi = str.length;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (tall(str.slice(0, mid)) <= h) lo = mid; else hi = mid - 1; }
      const cut = str.lastIndexOf(' ', lo) > 0 ? str.lastIndexOf(' ', lo) : lo;
      return [str.slice(0, cut), str.slice(cut).trimStart()];
    };
    let rest = [a, b];
    while (rest[0].text || rest[1].text) {
      const heads = 14;
      const need = heads + Math.max(tall(rest[0].text), tall(rest[1].text));
      room(Math.min(need, 300));
      const y = doc.y, h = bottom() - y - heads;
      doc.font('bold').fontSize(8).fillColor('#4d5863');
      rest.forEach((r, i) => doc.text(r.label, left + i * (col + gap), y, { width: col }));
      doc.font('body').fontSize(size).fillColor('#17202a');
      const parts = rest.map((r) => take(r.text, h));
      let end = y;
      parts.forEach(([now], i) => { doc.text(now, left + i * (col + gap), y + heads, { width: col }); end = Math.max(end, doc.y); });
      doc.y = end;
      rest = rest.map((r, i) => ({ ...r, text: parts[i][1] }));
      if (rest[0].text || rest[1].text) doc.addPage();
    }
  };
  const sides = (m) => [{ label: `${LANG[m.sourceLang]} · ${s.original}`, text: m.original }, { label: `${LANG[m.sourceLang === 'en' ? 'es' : 'en']} · ${s.translation}`, text: m.translation }];

  line(`${company} · ${s.title}`, { size: 16, bold: true });
  line(`${days ? s.last(days) : s.all}  ·  ${s.made} ${when(Date.now())}  ·  ${s.times} ${tz}${testTexting ? '  ·  TEST MODE' : ''}`, { size: 8.5, color: '#4d5863' });
  if (!log.length) { doc.moveDown(); line(s.none); }
  for (const m of log) {
    doc.moveDown(1);
    room(110);
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(1.2).stroke('#17202a');
    doc.y += 8;
    line(`${when(m.sentAt)}  ·  ${s.from}: ${m.foreman}`, { bold: true, size: 10.5 });
    doc.y += 4;
    pair(...sides(m), 10.5);
    doc.y += 8;
    for (const r of m.recipients) {
      const late = r.confirmReceivedAt - r.confirmedAt > 120_000 ? ` (${s.received} ${when(r.confirmReceivedAt)})` : '';
      const why = r.sms === 'sent' ? '' : ` (${s[r.sms]})`;
      line(r.confirmedAt ? `✓ ${r.name}: ${s.confirmed}, ${when(r.confirmedAt)}${late}` : `– ${r.name}: ${s.not}${why}`, { color: r.confirmedAt ? '#0f7a3d' : '#c62121' });
      for (const q of r.questions) {
        doc.y += 3;
        line(`${s.question} · ${r.name} · ${when(q.askedAt)}`, { bold: true, size: 9 });
        if (q.status === 'ready') pair(...sides(q), 9.5); else line(q.original || s.audio);
        doc.y += 4;
      }
    }
  }
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // writing in the footer must not start a new page
    doc.font('body').fontSize(8).fillColor('#4d5863').text(s.page(i + 1, count), left, doc.page.height - 40, { width, align: 'center', lineBreak: false });
  }
  doc.end();
}
