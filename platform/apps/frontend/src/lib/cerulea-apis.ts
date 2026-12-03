/**
 * Cerulea APIs Gateway Client (EXT-012, API-009, API-010).
 *
 * When `CERULEA_APIS_URL` is set, Next.js proxies DB, Auth/2FA, Billing, Mail,
 * and Blueprint compiler calls to the dedicated Cerulea APIs backend service
 * instead of executing them inline inside Next.js.
 */

export function getCeruleaApisUrl(): string | null {
  const url = process.env.CERULEA_APIS_URL?.trim();
  return url ? url.replace(/\/+$/, '') : null;
}

export async function proxyToCeruleaApis<T = unknown>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 5000
): Promise<{ proxied: boolean; ok?: boolean; status?: number; data?: T }> {
  const baseUrl = getCeruleaApisUrl();
  if (!baseUrl) {
    return { proxied: false };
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
    const data = (await res.json().catch(() => null)) as T;
    return { proxied: true, ok: res.ok, status: res.status, data };
  } catch {
    return { proxied: false };
  }
}
