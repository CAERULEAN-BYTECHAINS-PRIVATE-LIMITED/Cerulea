/**
 * SEC-022: Studio sign-in and sign-out landing validation.
 * Admits only a relative path on the Studio site; returns `/` for every other value
 * (including external URLs, protocol-relative `//`, backslashes, and `javascript:`).
 */
export function sanitizeStudioRedirect(raw: string | null | undefined, fallback = '/'): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/';
  }
  if (/[\r\n\0]/.test(trimmed) || /^\/+https?:/i.test(trimmed)) {
    return '/';
  }
  return trimmed;
}
