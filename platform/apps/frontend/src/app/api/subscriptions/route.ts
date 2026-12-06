import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(req.url);
  const wsId = url.searchParams.get("workspaceId") || "";
  const target = wsId
    ? `/api/billing/subscription?workspaceId=${encodeURIComponent(wsId)}`
    : "/api/billing/subscription";
  return forwardToCeruleaApis(req, target, {
    method: "GET",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return forwardToCeruleaApis(req, "/api/billing/cancel", {
    method: "POST",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
