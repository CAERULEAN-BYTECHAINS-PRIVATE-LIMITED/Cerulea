import { NextResponse, type NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV !== 'production';
  const apisUrl = (process.env.NEXT_PUBLIC_CERULEA_APIS_URL || process.env.CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');

  const scriptSrc = isDev
    ? `script-src 'self' 'unsafe-inline' 'unsafe-eval'`
    : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`;
  const styleSrc = `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`;
  const connectSrc = isDev
    ? `connect-src 'self' ${apisUrl} http://127.0.0.1:4000 http://localhost:4000 ws://127.0.0.1:3001 ws://localhost:3001`
    : `connect-src 'self' ${apisUrl}`;

  const csp = [
    `default-src 'self'`,
    scriptSrc,
    styleSrc,
    `img-src 'self' data: blob:`,
    `font-src 'self' data: https://fonts.gstatic.com`,
    connectSrc,
    `frame-ancestors 'none'`,
    `base-uri 'self'`,
  ].join('; ');

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set('Content-Security-Policy', csp);
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('X-Frame-Options', 'DENY');
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
