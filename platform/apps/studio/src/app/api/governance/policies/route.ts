import { forwardToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return forwardToCeruleaApis(req, '/api/explorer/governance', { method: 'GET' });
}
