// Runs the real OpenAI and Twilio code against a local stand-in and checks what goes over the wire.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createAi, UnusableInput } from '../src/ai.js';
import { createSms, SmsRejected } from '../src/sms.js';

async function fake(t, reply) {
  const seen = [];
  const srv = http.createServer(async (req, res) => {
    const c = []; for await (const x of req) c.push(x);
    seen.push({ url: req.url, headers: req.headers, body: Buffer.concat(c).toString() });
    const [status, out] = reply(req);
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(out));
  });
  await new Promise((ok) => srv.listen(0, ok));
  t.after(() => { srv.close(); srv.closeAllConnections(); });
  return { seen, url: `http://localhost:${srv.address().port}` };
}
const cfg = { openaiKey: 'sk-test', transcribeModel: 'gpt-transcribe', translateModel: 'gpt-6.2-sol', twilio: { sid: 'AC1', token: 'tok', from: '+15005550006' }, smsMode: 'twilio-test' };

test('OpenAI requests', async (t) => {
  const f = await fake(t, (r) => r.url.endsWith('/transcriptions') ? [200, { text: ' Dig here ' }]
    : [200, { object: 'response', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '{"source_language":"en","translation":"Caven aquí"}' }] }] }]);
  const ai = createAi(cfg, { baseURL: `${f.url}/v1` });
  assert.equal(await ai.transcribe(Buffer.from('abc'), 'audio/mp4'), 'Dig here');
  assert.match(f.seen[0].body, /filename="recording\.mp4"/);
  assert.match(f.seen[0].body, /name="languages\[\]"\r\n\r\nen/);
  assert.match(f.seen[0].body, /name="model"\r\n\r\ngpt-transcribe/);
  assert.deepEqual(await ai.translate('Dig here'), { sourceLang: 'en', translation: 'Caven aquí' });
  const b = JSON.parse(f.seen[1].body);
  assert.equal(b.text.format.type, 'json_schema'); assert.equal(b.input, 'Dig here'); assert.equal(b.store, false);
});

test('OpenAI: bad audio is final, other errors are not', async (t) => {
  let status = 400; const f = await fake(t, () => [status, { error: { message: 'x' } }]);
  const ai = createAi(cfg, { baseURL: `${f.url}/v1` });
  await assert.rejects(ai.transcribe(Buffer.from('a'), 'audio/webm'), UnusableInput);
  status = 401; await assert.rejects(ai.transcribe(Buffer.from('a'), 'audio/webm'), (e) => !(e instanceof UnusableInput));
});

test('Twilio request, refusal and outage', async (t) => {
  let status = 201; const f = await fake(t, () => [status, status === 201 ? { sid: 'SM9' } : { code: 21211, message: 'bad' }]);
  const sms = createSms(cfg, { apiBase: f.url });
  assert.equal(await sms.send('+15552013344', 'hola'), 'SM9');
  assert.equal(f.seen[0].url, '/2010-04-01/Accounts/AC1/Messages.json');
  assert.equal(f.seen[0].body, 'To=%2B15552013344&From=%2B15005550006&Body=hola');
  status = 400; await assert.rejects(sms.send('+1', 'x'), SmsRejected);
  status = 503; await assert.rejects(sms.send('+1', 'x'), (e) => !(e instanceof SmsRejected));
});
