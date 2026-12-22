import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  return forwardToCeruleaApis(req, `/api/projects/${encodeURIComponent(id)}/blueprint`, {
    method: "GET",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  return forwardToCeruleaApis(req, `/api/projects/${encodeURIComponent(id)}/blueprint`, {
    method: "PATCH",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
