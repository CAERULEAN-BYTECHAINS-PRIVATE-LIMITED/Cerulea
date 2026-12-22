import { getCeruleaApisUrl } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const baseUrl = getCeruleaApisUrl();
  if (!baseUrl) {
    return new Response(
      JSON.stringify({ ok: false, error: 'CERULEA_APIS_URL is not set.' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${baseUrl}/api/explorer/stream`, {
      method: 'GET',
      headers: { Accept: 'text/event-stream' },
      cache: 'no-store',
      signal: req.signal,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Cerulea APIs stream unreachable.',
      }),
      { status: 502, headers: { 'Content-Type': 'application/json' } },
    );
  }

  if (!upstream.ok || !upstream.body) {
    return new Response(
      JSON.stringify({ ok: false, error: `Stream returned HTTP ${upstream.status}` }),
      { status: upstream.status, headers: { 'Content-Type': 'application/json' } },
    );
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
