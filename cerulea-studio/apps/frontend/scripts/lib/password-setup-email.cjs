/**
 * Password-setup links for new accounts.
 *
 * issueSetupToken(sql, userId, hours) creates a single-use token on the same
 * "pwd:<userId>" identifier the app's reset page already accepts, replacing
 * any older one. sendSetupEmail() emails the link through Resend.
 * The link itself is never printed or logged by these helpers.
 */
const crypto = require('crypto');

const DEFAULT_BASE_URL = 'https://studio.cerulea.io';
const DEFAULT_HOURS = 72;

async function issueSetupToken(sql, userId, hours = DEFAULT_HOURS) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();
  const identifier = `pwd:${userId}`;
  await sql.transaction([
    sql`DELETE FROM "verificationTokens" WHERE identifier = ${identifier}`,
    sql`INSERT INTO "verificationTokens" (id, identifier, token, "expiresAt") VALUES (${crypto.randomUUID()}, ${identifier}, ${token}, ${expiresAt})`,
  ]);
  return { token, expiresAt, hours };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function buildEmail({ name, link, hours, signInUrl }) {
  const first = escapeHtml(String(name || '').trim().split(/\s+/)[0] || 'there');
  const subject = 'Set your Cerulea Studio password';
  const text = [
    `Hi ${first},`,
    '',
    'An account has been created for you on Cerulea Studio.',
    'Set your password to sign in:',
    '',
    link,
    '',
    `This link works once and expires in ${hours} hours.`,
    `Afterwards, sign in at ${signInUrl}`,
    '',
    "If you weren't expecting this email, you can ignore it.",
    '',
    'Caerulean Bytechains',
  ].join('\n');
  const html = `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f4f6f9;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#11274a">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px">
        <tr><td style="padding:32px 32px 8px">
          <div style="font-size:13px;font-weight:700;letter-spacing:.08em;color:#004aad;text-transform:uppercase">Cerulea Studio</div>
          <h1 style="margin:12px 0 0;font-size:22px;line-height:1.3">Set your password</h1>
        </td></tr>
        <tr><td style="padding:16px 32px 0;font-size:15px;line-height:1.6">
          <p style="margin:0 0 12px">Hi ${first},</p>
          <p style="margin:0 0 20px">An account has been created for you on Cerulea Studio. Set your password to sign in.</p>
          <p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#004aad;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px">Set your password</a></p>
          <p style="margin:0 0 8px;font-size:13px;color:#475a7d">This link works once and expires in ${hours} hours. After that, sign in at <a href="${escapeHtml(signInUrl)}" style="color:#004aad">${escapeHtml(signInUrl.replace(/^https?:\/\//, ''))}</a>.</p>
          <p style="margin:0 0 8px;font-size:13px;color:#475a7d">If the button doesn't work, copy this address into your browser:<br><span style="word-break:break-all;color:#11274a">${escapeHtml(link)}</span></p>
        </td></tr>
        <tr><td style="padding:24px 32px 32px;font-size:12px;color:#8695ac;border-top:1px solid #eef1f5">
          If you weren't expecting this email, you can ignore it. &middot; Caerulean Bytechains
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  return { subject, text, html };
}

async function sendSetupEmail({ to, name, token, hours, baseUrl = DEFAULT_BASE_URL }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('RESEND_API_KEY missing in .env.local');
  const base = baseUrl.replace(/\/+$/, '');
  const link = `${base}/auth/reset-password?token=${encodeURIComponent(token)}`;
  const { subject, text, html } = buildEmail({ name, link, hours, signInUrl: `${base}/auth/login` });
  // cbytechains.com is the verified sending domain on the email provider (cerulea.app and cerulea.io are not).
  const fromAddr = process.env.AUTH_EMAIL_FROM || 'noreply@cbytechains.com';
  const from = fromAddr.includes('<') ? fromAddr : `Cerulea Studio <${fromAddr}>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Email provider refused (${res.status}): ${body.message || body.name || 'unknown error'}`);
  return { id: body.id, from };
}

module.exports = { issueSetupToken, sendSetupEmail, DEFAULT_BASE_URL, DEFAULT_HOURS };
