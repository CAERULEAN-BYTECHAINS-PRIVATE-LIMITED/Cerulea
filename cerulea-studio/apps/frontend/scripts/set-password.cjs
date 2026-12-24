/**
 * Set or replace a Cerulea account's password from your own terminal.
 *
 *   node scripts/set-password.cjs <email>
 *
 * The password is typed at a hidden prompt (twice), hashed exactly the way the
 * app does (bcrypt, cost 10) and stored. It is never printed, logged or passed
 * on the command line, so it stays out of shell history.
 * Same rules as the app: 8-72 characters with an uppercase letter, a lowercase
 * letter, a number and a symbol from  !@#$%^&*()-_=+[]{};:'",.<>/?\|`~
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env.local'), quiet: true });
const crypto = require('crypto');
const readline = require('readline');
const bcrypt = require('bcryptjs');
const { neon } = require('@neondatabase/serverless');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = function (str) {
      // Echo the prompt itself, but nothing the user types.
      if (str.includes(question)) rl.output.write(question);
      else if (str === '\r\n' || str === '\n') rl.output.write('\n');
    };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

(async () => {
  const email = String(process.argv[2] || '').toLowerCase().trim();
  if (!email.includes('@')) { console.error('Usage: node scripts/set-password.cjs <email>'); process.exit(1); }
  if (!process.stdin.isTTY) { console.error('Run this in an interactive terminal so the password can be typed privately.'); process.exit(1); }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing in .env.local');
  const sql = neon(process.env.DATABASE_URL);

  const [user] = await sql`SELECT id FROM users WHERE email = ${email}`;
  if (!user) { console.error(`No account for ${email}.`); process.exit(1); }

  const first = await askHidden(`New password for ${email}: `);
  const SYMBOLS = "!@#$%^&*()-_=+[]{};:'\",.<>/?\\|`~";
  const missing = [
    [first.length >= 8, 'at least 8 characters'],
    [first.length <= 72, 'no more than 72 characters'],
    [/[A-Z]/.test(first), 'an uppercase letter'],
    [/[a-z]/.test(first), 'a lowercase letter'],
    [/[0-9]/.test(first), 'a number'],
    [[...first].some((c) => SYMBOLS.includes(c)), `a symbol from ${SYMBOLS}`],
  ].filter(([ok]) => !ok).map(([, label]) => label);
  if (missing.length) { console.error('Password needs: ' + missing.join(', ') + '. Nothing changed.'); process.exit(1); }
  const second = await askHidden('Type it again: ');
  if (first !== second) { console.error('The two entries did not match. Nothing changed.'); process.exit(1); }

  const hash = await bcrypt.hash(first, 10);
  const now = new Date().toISOString().split('.')[0] + 'Z';
  await sql.transaction([
    sql`UPDATE users SET "hashedPassword" = ${hash}, "updatedAt" = ${now} WHERE id = ${user.id}`,
    sql`DELETE FROM "verificationTokens" WHERE identifier = ${'pwd:' + user.id}`,
    sql`INSERT INTO "auditLogs" (id, "userId", "actorEmail", "actorType", action, resource, "resourceId", ip, status, "createdAt")
        VALUES (${crypto.randomUUID()}, ${user.id}, ${email}, 'system', 'auth.password.set', 'user', ${user.id}, NULL, 'success', ${now})`,
  ]);
  console.log(`Password set for ${email}. They can sign in now.`);
})().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
