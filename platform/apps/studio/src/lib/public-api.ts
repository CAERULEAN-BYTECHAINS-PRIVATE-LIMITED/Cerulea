import { NextRequest, NextResponse } from 'next/server';
import { forwardToCeruleaApis } from '@/lib/cerulea-apis';

export function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',
  };
}

export function optionsResponse() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

export function jsonCors(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: corsHeaders() });
}

export async function forwardPublicDeploymentRequest(
  req: NextRequest,
  targetPath: string
): Promise<NextResponse> {
  const extraHeaders: Record<string, string> = {};
  const apiKey = req.headers.get('x-api-key');
  if (apiKey) extraHeaders['x-api-key'] = apiKey;

  const res = await forwardToCeruleaApis(req, targetPath, { extraHeaders });
  for (const [k, v] of Object.entries(corsHeaders())) {
    res.headers.set(k, v);
  }
  return res;
}
