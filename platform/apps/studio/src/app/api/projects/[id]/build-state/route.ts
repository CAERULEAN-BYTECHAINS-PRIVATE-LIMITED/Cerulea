import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  return forwardToCeruleaApis(req, `/api/projects/${encodeURIComponent(id)}/build-state`, {
    method: "GET",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  return forwardToCeruleaApis(req, `/api/projects/${encodeURIComponent(id)}/build-state`, {
    method: "PUT",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
