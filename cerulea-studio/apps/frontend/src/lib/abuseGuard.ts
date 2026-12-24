// apps/frontend/src/lib/abuseGuard.ts
//
// Durable abuse protection for sign-up and sign-in.
//
// The in-memory limiter in rateLimit.ts only lives inside one serverless
// instance, so a script spread across instances is never slowed. These checks
// count attempts recorded in the auditLogs table instead, which every instance
// shares. On 2026-11-24 a single server address created seven throwaway
// accounts (four of them within seven seconds) and used them to probe
// cross-account access; every limit below would have stopped that.

import { db } from '@/db/client';
import { auditLogs } from '@/db/schema';
import { and, eq, gt, sql } from 'drizzle-orm';

/* ------------------------------------------------------------------ */
/* Tunables                                                            */
/* ------------------------------------------------------------------ */
export const SIGNUP_LIMIT_PER_IP_PER_DAY = 3;
export const SIGNUP_MIN_FILL_MS = 2500;          // bots submit instantly
export const SIGNUP_MAX_FORM_AGE_MS = 24 * 60 * 60 * 1000;
export const LOGIN_FAILS_PER_EMAIL_IP = 8;       // per 15 minutes
export const LOGIN_FAILS_PER_IP = 30;            // per 15 minutes
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------------ */
/* Email domains that can never belong to a real customer             */
/* ------------------------------------------------------------------ */
// RFC 2606 / RFC 6761 reserved names: nobody can receive mail at these.
const RESERVED_DOMAINS = new Set(['example.com', 'example.net', 'example.org']);
const RESERVED_TLDS = ['example', 'test', 'invalid', 'localhost', 'local'];

// Common throwaway-inbox providers.
const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'sharklasers.com',
  'grr.la', '10minutemail.com', '10minutemail.net', 'tempmail.com', 'temp-mail.org', 'temp-mail.io',
  'tempmailo.com', 'tempail.com', 'tempr.email', 'throwawaymail.com', 'yopmail.com', 'yopmail.net',
  'yopmail.fr', 'getnada.com', 'nada.email', 'dispostable.com', 'maildrop.cc', 'mailnesia.com',
  'mintemail.com', 'mohmal.com', 'trashmail.com', 'trashmail.de', 'trashmail.net', 'fakeinbox.com',
  'emailondeck.com', 'spamgourmet.com', 'mailcatch.com', 'moakt.com', 'emailfake.com', 'fakemail.net',
  'burnermail.io', 'inboxkitten.com', 'mail.tm', 'mailpoof.com', 'getairmail.com', 'discard.email',
  'harakirimail.com', 'spambox.us', 'mytemp.email', 'tmpmail.org', 'tmpmail.net', 'linshiyouxiang.net',
  'byom.de', '1secmail.com', '1secmail.net', '1secmail.org', 'mailsac.com', 'tmail.ws', 'emltmp.com',
]);

export function emailDomainProblem(email: string): string | null {
  const at = email.lastIndexOf('@');
  if (at < 1) return 'invalid';
  const domain = email.slice(at + 1).toLowerCase().trim();
  if (!domain.includes('.')) return 'invalid';
  if (RESERVED_DOMAINS.has(domain)) return 'reserved';
  const tld = domain.split('.').pop() || '';
  if (RESERVED_TLDS.includes(tld)) return 'reserved';
  // Match the domain or any parent (e.g. foo.mailinator.com).
  const parts = domain.split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    if (DISPOSABLE_DOMAINS.has(parts.slice(i).join('.'))) return 'disposable';
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Bot signals from the sign-up form                                   */
/* ------------------------------------------------------------------ */
// The form carries a hidden "website" field people never see, and the time
// the form was opened. A filled trap field or an instant submit is a bot.
export function formBotSignal(body: { website?: unknown; formStartedAt?: unknown }): string | null {
  if (typeof body.website === 'string' && body.website.trim() !== '') return 'honeypot';
  const started = Number(body.formStartedAt);
  if (!Number.isFinite(started) || started <= 0) return 'no-form-timestamp';
  const elapsed = Date.now() - started;
  if (elapsed < SIGNUP_MIN_FILL_MS) return 'too-fast';
  if (elapsed > SIGNUP_MAX_FORM_AGE_MS) return 'stale-form';
  return null;
}

/* ------------------------------------------------------------------ */
/* Durable counters (shared across all serverless instances)           */
/* ------------------------------------------------------------------ */
const isoSince = (ms: number) => new Date(Date.now() - ms).toISOString().split('.')[0] + 'Z';

async function countAudit(where: ReturnType<typeof and>): Promise<number> {
  try {
    const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(auditLogs).where(where);
    return Number(row?.n ?? 0);
  } catch {
    return 0; // never block a request because the counter could not be read
  }
}

/** Successful registrations from this address in the last 24 hours. */
export async function recentSignupsFromIp(ip: string): Promise<number> {
  if (!ip || ip === 'unknown') return 0;
  return countAudit(and(eq(auditLogs.action, 'auth.register'), eq(auditLogs.ip, ip), gt(auditLogs.createdAt, isoSince(DAY_MS))));
}

/** True when sign-in should be refused for this email from this address. */
export async function loginLocked(email: string, ip: string): Promise<boolean> {
  const since = isoSince(LOGIN_WINDOW_MS);
  const [pair, fromIp] = await Promise.all([
    countAudit(and(eq(auditLogs.action, 'auth.login.failed'), eq(auditLogs.actorEmail, email), eq(auditLogs.ip, ip), gt(auditLogs.createdAt, since))),
    ip && ip !== 'unknown'
      ? countAudit(and(eq(auditLogs.action, 'auth.login.failed'), eq(auditLogs.ip, ip), gt(auditLogs.createdAt, since)))
      : Promise.resolve(0),
  ]);
  return pair >= LOGIN_FAILS_PER_EMAIL_IP || fromIp >= LOGIN_FAILS_PER_IP;
}

/** Client address from a NextAuth v4 internal request (plain header object). */
export function ipFromHeaders(headers: Record<string, unknown> | undefined): string {
  const h = headers || {};
  const fwd = h['x-forwarded-for'];
  const first = Array.isArray(fwd) ? fwd[0] : fwd;
  if (typeof first === 'string' && first) return first.split(',')[0].trim();
  const real = h['x-real-ip'];
  return typeof real === 'string' && real ? real : 'unknown';
}
