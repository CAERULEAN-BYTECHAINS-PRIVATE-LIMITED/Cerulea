import { getSession } from '@/lib/auth';
import { forwardToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = await getSession();
  return forwardToCeruleaApis(req, '/api/operator/projects', {
    method: 'GET',
    accessToken: session?.accessToken,
    deviceId: session?.deviceId,
  });
}
