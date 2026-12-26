/** The carrier or Twilio said no for good (bad number, opted out...). Don't retry. */
export class SmsRejected extends Error {}

export function createSms(cfg, { apiBase = 'https://api.twilio.com' } = {}) {
  if (cfg.smsMode === 'log') {
    return { async send(to) { console.log(`[test texting] would text ${to.slice(0, 2)}******${to.slice(-2)}`); return 'test'; } };
  }
  const { sid, token, from } = cfg.twilio;
  return {
    async send(to, body) {
      const res = await fetch(`${apiBase}/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: { authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64') },
        body: new URLSearchParams({ To: to, From: from, Body: body }),
        signal: AbortSignal.timeout(20_000),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) return out.sid;
      const msg = `Twilio ${out.code || res.status}: ${out.message || 'error'}`;
      // 401/403/404 are account setup problems: keep the text queued so it goes out once fixed.
      if (res.status === 400) throw new SmsRejected(msg);
      throw new Error(msg);
    },
  };
}
