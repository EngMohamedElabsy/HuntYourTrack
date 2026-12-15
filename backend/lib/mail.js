'use strict';
/* One place a password-reset link is delivered from, with a transport that does not lie.
 *
 * Two transports, chosen by configuration:
 *
 *   http  MAIL_HTTP_URL + MAIL_HTTP_TOKEN + MAIL_FROM are set: the message is POSTed as
 *         JSON {from,to,subject,text} with an Authorization: Bearer header. That is the
 *         shape Resend, Postmark's single-send endpoint and most transactional providers
 *         accept, and it needs no dependency.
 *
 *   log   Nothing is configured: the message is written to the server log and kept in a
 *         small in-memory outbox the admin console shows, labelled as the development
 *         transport. A demo on a laptop has no inbox, so this is what makes the flow
 *         demonstrable end to end instead of pretending a mail went out.
 *
 * There is deliberately no SMTP client here: the repository has no mail library, and a
 * hand-written STARTTLS/AUTH exchange is not something to put in an auth path at this hour.
 * SMTP would mean adding nodemailer; the HTTP transport above avoids that.
 */
const failures = require('./failures');

const OUTBOX_LIMIT = 20;
const outbox = [];

function config() {
  return {
    url: process.env.MAIL_HTTP_URL || '',
    token: process.env.MAIL_HTTP_TOKEN || '',
    from: process.env.MAIL_FROM || 'HuntYourTrack <no-reply@huntyourtrack.local>',
  };
}

function mode() {
  const c = config();
  return c.url && c.token ? 'http' : 'log';
}

function describe() {
  const c = config();
  return { mode: mode(), from: c.from, endpoint: c.url || null, outbox: outbox.length };
}

async function send({ to, subject, text }) {
  const c = config();
  const message = { from: c.from, to, subject, text, at: new Date().toISOString(), mode: mode() };
  if (mode() === 'http') {
    try {
      const res = await fetch(c.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.token}` },
        body: JSON.stringify({ from: c.from, to, subject, text }),
      });
      message.delivered = res.ok;
      message.status = res.status;
      if (!res.ok) {
        /* A REFUSED MESSAGE USED TO LEAVE NO TRACE AT ALL. The transport's answer was kept on the
         * object and the caller never read it, so a provider that refused every message produced
         * "we sent you a link" and nothing in the log. The answer to the caller cannot change - the
         * forgot route answers the same way whether or not an address has an account, which is the
         * one thing that endpoint must never leak - so the failure is said where it can be read:
         * a coded line in the log, in the same vocabulary as every other failure. */
        const code = failures.upstreamCode(res.status, '');
        message.code = code;
        console.error(`[mail] ${code}: the provider refused the message with ${res.status}. `
          + `Nothing was delivered. ${failures.CODES[code].fix}`);
      }
    } catch (err) {
      message.delivered = false;
      message.error = String((err && err.message) || err);
      message.code = 'UPSTREAM_FAILED';
      console.error(`[mail] UPSTREAM_FAILED: the provider could not be reached (${message.error}). `
        + `Nothing was delivered. ${failures.CODES.UPSTREAM_FAILED.fix}`);
    }
  } else {
    message.delivered = false;
    // The development transport: the message is on the server log, on purpose.
    console.log(`[mail:development] to=${to} subject=${subject}\n${text}`);
  }
  outbox.unshift(message);
  if (outbox.length > OUTBOX_LIMIT) outbox.length = OUTBOX_LIMIT;
  return message;
}

/* The development outbox, newest first. The admin console reads it; with the http transport
 * it is still the record of what was handed to the provider, which is useful either way. */
function recent() {
  return outbox.slice();
}

module.exports = { send, describe, recent, mode };
