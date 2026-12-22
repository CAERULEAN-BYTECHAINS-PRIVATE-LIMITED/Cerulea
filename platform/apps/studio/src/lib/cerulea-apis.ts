import { NextResponse } from 'next/server';

/**
 * Cerulea APIs Gateway Client (EXT-012, API-009, API-010).
 *
 * Strictly requires `CERULEA_APIS_URL` — no hardcoded localhost URLs, no silent
 * fallbacks to local SQLite/bcrypt/Stripe/Gemini.
 */
export function getCeruleaApisUrl(): string | null {
  const url = process.env.CERULEA_APIS_URL?.trim();
  return url ? url.replace(/\/+$/, '') : null;
}

export function requireCeruleaApisUrl(): string {
  const url = getCeruleaApisUrl();
  if (!url) {
    throw new Error('CERULEA_APIS_URL is required; local inline database/auth/billing fallbacks are disabled.');
  }
  return url;
}

export async function proxyToCeruleaApis<T = unknown>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 10_000
): Promise<{ proxied: boolean; ok: boolean; status: number; data: T | null; error?: string }> {
  const baseUrl = getCeruleaApisUrl();
  if (!baseUrl) {
    return {
      proxied: false,
      ok: false,
      status: 503,
      data: null,
      error: 'CERULEA_APIS_URL is not set.',
    };
  }

  try {
    const res = await fetch(`${baseUrl}${path.startsWith('/') ? path : `/${path}`}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => null)) as T | null;
    return { proxied: true, ok: res.ok, status: res.status, data };
  } catch (err) {
    return {
      proxied: false,
      ok: false,
      status: 502,
      data: null,
      error: err instanceof Error ? err.message : 'Cerulea APIs backend unreachable.',
    };
  }
}

export async function forwardToCeruleaApis(
  req: Request,
  targetPath: string,
  opts: {
    method?: string;
    body?: string;
    accessToken?: string;
    deviceId?: string;
    extraHeaders?: Record<string, string>;
    timeoutMs?: number;
  } = {}
): Promise<NextResponse> {
  const authHeader = opts.accessToken
    ? `Bearer ${opts.accessToken}`
    : req.headers.get('authorization') || undefined;

  const headers: Record<string, string> = {
    'Content-Type': req.headers.get('content-type') || 'application/json',
    ...(authHeader ? { Authorization: authHeader } : {}),
    ...(opts.deviceId
      ? { 'x-cerulea-device': opts.deviceId }
      : req.headers.get('x-cerulea-device')
      ? { 'x-cerulea-device': req.headers.get('x-cerulea-device')! }
      : {}),
    ...(opts.extraHeaders || {}),
  };

  const method = opts.method ?? req.method;
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? (opts.body !== undefined ? opts.body : await req.text()) : undefined;

  const result = await proxyToCeruleaApis(
    targetPath,
    {
      method,
      headers,
      ...(body !== undefined ? { body } : {}),
    },
    opts.timeoutMs,
  );

  if (!result.proxied) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: result.status === 503 ? 'CERULEA_APIS_UNCONFIGURED' : 'CERULEA_APIS_UNREACHABLE',
          message: result.error || 'Cerulea APIs service is unavailable.',
        },
      },
      { status: result.status }
    );
  }

  return NextResponse.json(result.data ?? { ok: result.ok }, { status: result.status });
}
