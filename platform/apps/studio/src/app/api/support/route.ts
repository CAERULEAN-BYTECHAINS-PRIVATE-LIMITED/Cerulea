import { getSession } from '@/lib/auth';
import { forwardToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = await getSession();
  return forwardToCeruleaApis(req, '/api/support', {
    method: 'GET',
    accessToken: session?.accessToken,
    deviceId: session?.deviceId,
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  return forwardToCeruleaApis(req, '/api/support', {
    method: 'POST',
    accessToken: session?.accessToken,
    deviceId: session?.deviceId,
  });
}
