// apps/frontend/src/middleware.ts
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import {
  type Division,
  isControlHostHeader,
  isStudioHostHeader,
  resolveDivisionFromPath,
} from '@/lib/division';

const PUBLIC_PATHS = [
  '/auth/',
  '/pricing',
  '/explorer',
  '/app/',
  '/api/',
  '/_next/',
  '/favicon.ico',
  '/brand/',
  '/.well-known/',
  '/docs',
  '/robots.txt',
  '/icon',
  '/apple-icon',
];

function isPublicPath(pathname: string, isStudioHost: boolean): boolean {
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    return true;
  }
  if (!isStudioHost && resolveDivisionFromPath(pathname) !== null) {
    return true;
  }
  return false;
}

function buildCspHeader(nonce: string): string {
  const isDev = process.env.NODE_ENV !== 'production';
  const scriptSrc = isDev
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline' 'unsafe-eval'`
    : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline'`;
  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' ws: wss: http: https:",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

function finalizeResponse(
  res: NextResponse,
  division: Division | null,
  nonce: string,
): NextResponse {
  if (division) {
    res.cookies.set('cerulea_division', division, {
      path: '/',
      sameSite: 'lax',
    });
  }
  res.headers.set('Content-Security-Policy', buildCspHeader(nonce));
  return res;
}

export async function middleware(req: NextRequest) {
  const host = req.headers.get('host') || '';
  const { pathname, search } = req.nextUrl;
  const division = resolveDivisionFromPath(pathname);
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');

  const isStudioHost = isStudioHostHeader(host);
  const isAdminHost = isControlHostHeader(host);

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', nonce);
  if (division) {
    requestHeaders.set('x-cerulea-division', division);
  }

  // Studio host root ("/") without division or project shows the DivisionChooser (STU-001)
  if (
    isStudioHost &&
    pathname === '/' &&
    !req.nextUrl.searchParams.has('division') &&
    !req.nextUrl.searchParams.has('project')
  ) {
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    return finalizeResponse(res, division, nonce);
  }

  // Public paths (auth, pricing, interface routes, assets, brand, well-known, docs, robots.txt)
  if (isPublicPath(pathname, isStudioHost)) {
    if (isStudioHost) {
      const url = req.nextUrl.clone();
      if (division && !url.searchParams.has('division')) url.searchParams.set('division', division);
      if (division || pathname.startsWith('/studio')) {
        if (!url.searchParams.has('studio')) url.searchParams.set('studio', '1');
      }
      const res = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
      return finalizeResponse(res, division, nonce);
    }
    if (isAdminHost) {
      const url = req.nextUrl.clone();
      if (!url.searchParams.has('admin')) url.searchParams.set('admin', '1');
      const res = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
      return finalizeResponse(res, division, nonce);
    }
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    return finalizeResponse(res, division, nonce);
  }

  // Auth check — applies to all protected routes across all hosts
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
      signoutUrl.searchParams.set('next', `${loginUrl.pathname}${loginUrl.search}`);
      return finalizeResponse(NextResponse.redirect(signoutUrl), division, nonce);
    }

    return finalizeResponse(NextResponse.redirect(loginUrl), division, nonce);
  }

  // Admin subdomain or /admin path on main host: only allow operator role (STU-150)
  if (isAdminHost || pathname.startsWith('/admin')) {
    const isAdminUser = (token.role as string) === 'operator';

    if (!isAdminUser) {
      const mainUrl = req.nextUrl.clone();
      mainUrl.host = host.replace(/^control\./, '');
      mainUrl.pathname = '/dashboard';
      mainUrl.search = '';
      return finalizeResponse(NextResponse.redirect(mainUrl), division, nonce);
    }

    if (isAdminHost) {
      const url = req.nextUrl.clone();
      if (!url.searchParams.has('admin')) url.searchParams.set('admin', '1');
      if (pathname === '/') {
        url.pathname = '/admin';
      } else if (!pathname.startsWith('/admin')) {
        url.pathname = `/admin${pathname}`;
      }
      return finalizeResponse(NextResponse.rewrite(url, { request: { headers: requestHeaders } }), division, nonce);
    }
  }

  const plan = token.plan as string | undefined;
  const divisionPlans = (token.divisionPlans as Partial<Record<Division, string>> | undefined) ?? {};
  const isOperator = (token.role as string) === 'operator';

  // STU-008 & STU-009: Per-division subscription gate and planless gate
  if (
    !isOperator &&
    pathname !== '/pricing' &&
    !pathname.startsWith('/checkout') &&
    pathname !== '/dashboard/billing'
  ) {
    const hasAnyDivisionPlan = Object.values(divisionPlans).some((p) => Boolean(p) && p !== 'free');
    const hasDivisionSub = division
      ? Boolean(divisionPlans[division]) || (Object.keys(divisionPlans).length === 0 && Boolean(plan) && plan !== 'free')
      : (Boolean(plan) && plan !== 'free') || hasAnyDivisionPlan;

    if (!hasDivisionSub) {
      const pricingUrl = req.nextUrl.clone();
      if (isStudioHost && process.env.NODE_ENV === 'production') {
        pricingUrl.host = host.replace(/^studio\./, '');
      }
      pricingUrl.pathname = '/pricing';
      pricingUrl.search = '';
      if (division) {
        pricingUrl.searchParams.set('division', division);
      } else {
        const cookieDiv = req.cookies.get('cerulea_division')?.value;
        if (cookieDiv === 'dapps' || cookieDiv === 'enterprise' || cookieDiv === 'govt') {
          pricingUrl.searchParams.set('division', cookieDiv);
        }
      }
      return finalizeResponse(NextResponse.redirect(pricingUrl), division, nonce);
    }
  }

  // Apply studio subdomain rewrite AFTER auth/pricing checks pass (STU-002)
  if (isStudioHost) {
    const url = req.nextUrl.clone();
    if (division) {
      url.pathname = '/';
      url.searchParams.set('division', division);
    }
    if (!url.searchParams.has('studio')) url.searchParams.set('studio', '1');
    const res = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    return finalizeResponse(res, division, nonce);
  }

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  return finalizeResponse(res, division, nonce);
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
