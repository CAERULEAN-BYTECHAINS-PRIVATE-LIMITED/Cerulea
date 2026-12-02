export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { getSession } from '@/lib/auth';
import { rawSqlite as sqlite } from '@/db/client';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function ensureTotpTable() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS userTotp (
      userId TEXT PRIMARY KEY,
      secret TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0,
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function generateBase32Secret(bytes = 20): string {
  const buf = crypto.randomBytes(bytes);
  let out = '';
  let bits = 0;
  let value = 0;
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function base32ToBuffer(b32: string): Buffer {
  const clean = b32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function verifyTotpCode(secret: string, code: string): boolean {
  const cleanCode = code.trim().replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const key = base32ToBuffer(secret);
  const counter = Math.floor(Date.now() / 1000 / 30);

  for (let delta = -1; delta <= 1; delta++) {
    const msg = Buffer.alloc(8);
    const step = BigInt(counter + delta);
    msg.writeBigUInt64BE(step);
    const hmac = crypto.createHmac('sha1', key).update(msg).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const bin =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    const otp = String(bin % 1_000_000).padStart(6, '0');
    if (otp === cleanCode) return true;
  }
  return false;
}

async function loadControlsRegister(): Promise<{ statement: string; controls: any[] }> {
  try {
    const repoRoot = path.resolve(process.cwd(), '..', '..', '..');
    const raw = await fs.readFile(path.join(repoRoot, 'security', 'controls.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      statement: String(parsed?.statement || 'Controls implemented, certification not held.'),
      controls: Array.isArray(parsed?.controls) ? parsed.controls : [],
    };
  } catch {
    return { statement: 'Controls implemented, certification not held.', controls: [] };
  }
}

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  ensureTotpTable();
  const row = sqlite
    .prepare('SELECT secret, enabled, updatedAt FROM userTotp WHERE userId = ?')
    .get(session.user.id) as { secret: string; enabled: number; updatedAt: string } | undefined;

  const controls = await loadControlsRegister();

  return NextResponse.json({
    ok: true,
    enabled: Boolean(row?.enabled),
    enrolledPending: Boolean(row && !row.enabled),
    updatedAt: row?.updatedAt || null,
    controls,
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  ensureTotpTable();
  const body = await req.json();
  const action = String(body?.action || '');
  const email = session.user.email || session.user.id;

  if (action === 'enroll') {
    const secret = generateBase32Secret();
    sqlite
      .prepare(
        `INSERT INTO userTotp (userId, secret, enabled, updatedAt)
         VALUES (?, ?, 0, datetime('now'))
         ON CONFLICT(userId) DO UPDATE SET secret = excluded.secret, enabled = 0, updatedAt = datetime('now')`
      )
      .run(session.user.id, secret);

    const otpauthUrl = `otpauth://totp/Cerulea:${encodeURIComponent(email)}?secret=${secret}&issuer=Cerulea`;
    return NextResponse.json({ ok: true, enabled: false, secret, otpauthUrl });
  }

  if (action === 'verify') {
    const code = String(body?.code || '');
    const row = sqlite
      .prepare('SELECT secret FROM userTotp WHERE userId = ?')
      .get(session.user.id) as { secret: string } | undefined;
    if (!row) {
      return NextResponse.json({ ok: false, error: 'Enroll TOTP first.' }, { status: 400 });
    }
    if (!verifyTotpCode(row.secret, code)) {
      return NextResponse.json({ ok: false, error: 'Invalid 6-digit TOTP code.' }, { status: 400 });
    }
    sqlite
      .prepare(`UPDATE userTotp SET enabled = 1, updatedAt = datetime('now') WHERE userId = ?`)
      .run(session.user.id);
    return NextResponse.json({ ok: true, enabled: true });
  }

  if (action === 'disable') {
    sqlite.prepare('DELETE FROM userTotp WHERE userId = ?').run(session.user.id);
    return NextResponse.json({ ok: true, enabled: false });
  }

  return NextResponse.json({ ok: false, error: 'Unsupported action' }, { status: 400 });
}
