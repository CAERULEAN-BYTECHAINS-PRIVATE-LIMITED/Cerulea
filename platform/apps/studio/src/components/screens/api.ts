export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
}

export async function fetchJson<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
      ...init,
    });

    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    const body = isJson ? await res.json().catch(() => null) : null;

    if (!res.ok) {
      if (res.status === 401 && typeof window !== 'undefined') {
        const path = window.location.pathname || '/';
        const isPublicPage = path.startsWith('/auth/') || path === '/' || path.startsWith('/pricing') || path.startsWith('/explorer');
        if (!isPublicPage) {
          const next = `${window.location.pathname}${window.location.search || ''}`;
          window.location.replace(`/auth/login?next=${encodeURIComponent(next)}`);
        }
      }
      const msg =
        (body &&
          typeof body === 'object' &&
          ((body as { error?: { message?: string } | string; message?: string }).message ||
            (typeof (body as { error?: unknown }).error === 'string'
              ? ((body as { error: string }).error)
              : (body as { error?: { message?: string } }).error?.message))) ||
        `Request failed (${res.status})`;
      return { ok: false, status: res.status, data: null, error: String(msg) };
    }

    return { ok: true, status: res.status, data: body as T, error: null };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Network request failed',
    };
  }
}

export function extractArray<T>(payload: unknown, keys: string[] = ['items', 'data', 'rows', 'results']): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    for (const k of keys) {
      if (Array.isArray(obj[k])) return obj[k] as T[];
    }
  }
  return [];
}

export function formatDate(value?: string | null): string {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString();
}

export function formatShortHash(value?: string | null, head = 10, tail = 6): string {
  if (!value) return '-';
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}
