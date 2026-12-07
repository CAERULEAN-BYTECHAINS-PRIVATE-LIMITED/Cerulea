// apps/frontend/src/middleware.ts
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';

const PUBLIC_PATHS = [
  '/auth/',
  '/pricing',
  '/explorer',
  '/api/',
  '/_next/',
  '/favicon.ico',
  '/brand/',
  '/.well-known/',
  '/robots.txt',
];

const DIVISION_PREFIXES = [
  { prefix: '/dapps', division: 'dapps' },
  { prefix: '/enterprise', division: 'enterprise' },
  { prefix: '/govt', division: 'govt' },
] as const;

function resolveDivision(pathname: string): string | null {
  for (const entry of DIVISION_PREFIXES) {
    if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
      return entry.division;
    }
  }
  return null;
}

function isPublicPath(pathname: string, isStudioHost: boolean): boolean {
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    return true;
  }
  if (!isStudioHost && resolveDivision(pathname) !== null) {
    return true;
  }
  return false;
}

function withDivisionHeadersAndCookie(
  req: NextRequest,
  res: NextResponse,
  division: string | null,
): NextResponse {
  if (division) {
    res.cookies.set('cerulea_division', division, {
      path: '/',
      sameSite: 'lax',
    });
  }
  return res;
}

export async function middleware(req: NextRequest) {
  const host = req.headers.get('host') || '';
  const { pathname, search } = req.nextUrl;
  const division = resolveDivision(pathname);

  const isStudioHost =
    host.startsWith('studio.') ||
    host === 'studio.localhost:3000' ||
    host === 'studio.localhost';

  const isAdminHost =
    host.startsWith('control.') ||
    host === 'control.localhost:3000' ||
    host === 'control.localhost';

  const requestHeaders = new Headers(req.headers);
  if (division) {
    requestHeaders.set('x-cerulea-division', division);
  }

  // Always allow public paths through (auth, pricing, api, _next, and marketing division pages on main host)
  if (isPublicPath(pathname, isStudioHost)) {
    if (isStudioHost) {
      const url = req.nextUrl.clone();
      if (!url.searchParams.has('studio')) url.searchParams.set('studio', '1');
      if (division && !url.searchParams.has('division')) url.searchParams.set('division', division);
      const res = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
      return withDivisionHeadersAndCookie(req, res, division);
    }
    if (isAdminHost) {
      const url = req.nextUrl.clone();
      if (!url.searchParams.has('admin')) url.searchParams.set('admin', '1');
      return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    }
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    return withDivisionHeadersAndCookie(req, res, division);
  }

  // Auth check — applies to all hosts
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  if (!token || !token.accessToken) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.search = '';
    loginUrl.searchParams.set('next', `${pathname}${search}`);
    loginUrl.pathname = '/auth/login';

    const hasSessionCookie =
      req.cookies.has('next-auth.session-token') ||
      req.cookies.has('__Secure-next-auth.session-token');

    if (hasSessionCookie) {
      const signoutUrl = req.nextUrl.clone();
      signoutUrl.pathname = '/api/auth/force-signout';
      signoutUrl.search = '';
      signoutUrl.searchParams.set('next', loginUrl.toString());
      return withDivisionHeadersAndCookie(req, NextResponse.redirect(signoutUrl), division);
    }

    return withDivisionHeadersAndCookie(req, NextResponse.redirect(loginUrl), division);
  }

  // Admin subdomain: only allow operator role
  if (isAdminHost) {
    const isAdminUser = (token.role as string) === 'operator';

    if (!isAdminUser) {
      const mainUrl = req.nextUrl.clone();
      mainUrl.host = host.replace(/^control\./, '');
      mainUrl.pathname = '/dashboard';
      mainUrl.search = '';
      return NextResponse.redirect(mainUrl);
    }

    const url = req.nextUrl.clone();
    if (!url.searchParams.has('admin')) url.searchParams.set('admin', '1');
    if (pathname === '/') {
      url.pathname = '/admin';
    } else if (!pathname.startsWith('/admin')) {
      url.pathname = `/admin${pathname}`;
    }
    return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
  }

  const plan = token.plan as string | undefined;
  const isOperator = (token.role as string) === 'operator';
  if (!isOperator && (!plan || plan === 'free') && pathname !== '/pricing' && pathname !== '/dashboard/billing') {
    const pricingUrl = req.nextUrl.clone();
    if (isStudioHost && process.env.NODE_ENV === 'production') {
      pricingUrl.host = host.replace(/^studio\./, '');
    }
    pricingUrl.pathname = '/pricing';
    return withDivisionHeadersAndCookie(req, NextResponse.redirect(pricingUrl), division);
  }

  // Apply studio subdomain rewrite AFTER auth/pricing checks pass
  if (isStudioHost) {
    const url = req.nextUrl.clone();
    if (division) {
      url.pathname = '/';
      url.searchParams.set('division', division);
    }
    if (!url.searchParams.has('studio')) url.searchParams.set('studio', '1');
    const res = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    return withDivisionHeadersAndCookie(req, res, division);
  }

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  return withDivisionHeadersAndCookie(req, res, division);
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
