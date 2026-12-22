import { NextRequest } from 'next/server';
import { forwardPublicDeploymentRequest, optionsResponse } from '@/lib/public-api';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return optionsResponse();
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ deploymentId: string }> | { deploymentId: string } }
) {
  const { deploymentId } = await Promise.resolve(context.params);
  return forwardPublicDeploymentRequest(
    req,
    `/api/v1/deployments/${encodeURIComponent(deploymentId)}/schema`
  );
}
