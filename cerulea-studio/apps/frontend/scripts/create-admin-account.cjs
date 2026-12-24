/**
 * Create a full-access (owner-level) Cerulea account WITHOUT a password.
 *
 *   node scripts/create-admin-account.cjs <email> "<Full name>" [--standard] [--no-email]
 *        [--company "<Company>"] [--role "<Role>"] [--hours 72] [--base-url https://studio.cerulea.io]
 *
 * By default the account gets the same access as the owner account:
 * isTestAccount = true, which unlocks every division (dApps, Enterprise,
 * Government) and the control panel. --standard creates a normal account.
 *
 * No password is set here. Unless --no-email is given, the person is emailed a
 * single-use password-setup link (valid 72 hours). Other ways to set it:
 *   - node scripts/send-password-setup.cjs <email>   (send a fresh link)
 *   - node scripts/set-password.cjs <email>          (typed locally, never shown)
 *
 * Refuses to touch an account that already exists.
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env.local'), quiet: true });
const crypto = require('crypto');
const { neon } = require('@neondatabase/serverless');
const { issueSetupToken, sendSetupEmail, DEFAULT_BASE_URL, DEFAULT_HOURS } = require('./lib/password-setup-email.cjs');

function arg(flag) {
  const i = process.argv.indexOf(flag);
  return i > -1 ? process.argv[i + 1] : undefined;
}

(async () => {
  const VALUE_FLAGS = ['--company', '--role', '--hours', '--base-url'];
  const argv = process.argv.slice(2);
  const [email0, name] = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && VALUE_FLAGS.includes(argv[i - 1])));
  const fullAccess = !argv.includes('--standard');
  const sendEmail = !argv.includes('--no-email');
  const email = String(email0 || '').toLowerCase().trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name) {
    console.error('Usage: node scripts/create-admin-account.cjs <email> "<Full name>" [--company X] [--role Y]');
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing in .env.local');
  const sql = neon(process.env.DATABASE_URL);

  const existing = await sql`SELECT id FROM users WHERE email = ${email}`;
  if (existing.length) {
    console.error(`An account for ${email} already exists. Nothing changed.`);
    process.exit(1);
  }

  const now = new Date().toISOString().split('.')[0] + 'Z';
  const userId = crypto.randomUUID();
  await sql.transaction([
    sql`INSERT INTO users (id, email, "hashedPassword", name, "isTestAccount", "createdAt", "updatedAt")
        VALUES (${userId}, ${email}, NULL, ${name}, ${fullAccess}, ${now}, ${now})`,
    sql`INSERT INTO profiles (id, "userId", "displayName", company, role, "createdAt")
        VALUES (${crypto.randomUUID()}, ${userId}, ${name}, ${arg('--company') ?? 'Caerulean Bytechains'}, ${arg('--role') ?? null}, ${now})`,
    sql`INSERT INTO "auditLogs" (id, "userId", "actorEmail", "actorType", action, resource, "resourceId", metadata, ip, status, "createdAt")
        VALUES (${crypto.randomUUID()}, ${userId}, ${email}, 'system', 'admin.account.create', 'user', ${userId},
                ${JSON.stringify({ access: fullAccess ? 'full (isTestAccount)' : 'standard', passwordSet: false, via: 'scripts/create-admin-account.cjs' })}, NULL, 'success', ${now})`,
  ]);

  const [row] = await sql`SELECT email, name, "isTestAccount", ("hashedPassword" IS NOT NULL) AS "hasPassword" FROM users WHERE id = ${userId}`;
  console.log('Created:', JSON.stringify(row));

  if (!sendEmail) {
    console.log(`No email sent (--no-email). Send one later with: node scripts/send-password-setup.cjs ${email}`);
    return;
  }
  const hours = Number(arg('--hours') || DEFAULT_HOURS);
  const { token } = await issueSetupToken(sql, userId, hours);
  const sent = await sendSetupEmail({ to: email, name, token, hours, baseUrl: arg('--base-url') || DEFAULT_BASE_URL });
  await sql`INSERT INTO "auditLogs" (id, "userId", "actorEmail", "actorType", action, resource, "resourceId", metadata, ip, status, "createdAt")
            VALUES (${crypto.randomUUID()}, ${userId}, ${email}, 'system', 'auth.password.setup_sent', 'user', ${userId},
                    ${JSON.stringify({ emailId: sent.id, hours })}, NULL, 'success', ${now})`;
  console.log(`Password-setup email accepted for delivery to ${email} (provider id ${sent.id}, from ${sent.from}). Link valid ${hours}h, single use.`);
})().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
