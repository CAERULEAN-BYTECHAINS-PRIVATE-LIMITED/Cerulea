/**
 * Email a password-setup link to an existing account.
 *
 *   node scripts/send-password-setup.cjs <email> [--hours 72] [--base-url https://studio.cerulea.io]
 *
 * Issues a fresh single-use link (older links for the account stop working)
 * and emails it. The link is never printed.
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env.local'), quiet: true });
const crypto = require('crypto');
const { neon } = require('@neondatabase/serverless');
const { issueSetupToken, sendSetupEmail, DEFAULT_BASE_URL, DEFAULT_HOURS } = require('./lib/password-setup-email.cjs');

const arg = (flag) => { const i = process.argv.indexOf(flag); return i > -1 ? process.argv[i + 1] : undefined; };

(async () => {
  const email = String(process.argv[2] || '').toLowerCase().trim();
  if (!email.includes('@')) { console.error('Usage: node scripts/send-password-setup.cjs <email> [--hours N] [--base-url URL]'); process.exit(1); }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing in .env.local');
  const sql = neon(process.env.DATABASE_URL);

  const [user] = await sql`SELECT id, email, name FROM users WHERE email = ${email}`;
  if (!user) { console.error(`No account for ${email}.`); process.exit(1); }

  const hours = Number(arg('--hours') || DEFAULT_HOURS);
  const { token } = await issueSetupToken(sql, user.id, hours);
  const sent = await sendSetupEmail({ to: user.email, name: user.name, token, hours, baseUrl: arg('--base-url') || DEFAULT_BASE_URL });

  const now = new Date().toISOString().split('.')[0] + 'Z';
  await sql`INSERT INTO "auditLogs" (id, "userId", "actorEmail", "actorType", action, resource, "resourceId", metadata, ip, status, "createdAt")
            VALUES (${crypto.randomUUID()}, ${user.id}, ${user.email}, 'system', 'auth.password.setup_sent', 'user', ${user.id},
                    ${JSON.stringify({ emailId: sent.id, hours })}, NULL, 'success', ${now})`;
  console.log(`Password-setup email accepted for delivery to ${user.email} (provider id ${sent.id}, from ${sent.from}). Link valid ${hours}h, single use.`);
})().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
