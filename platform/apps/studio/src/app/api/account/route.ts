import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return forwardToCeruleaApis(req, "/api/auth/me", {
    method: "GET",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}

export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return forwardToCeruleaApis(req, "/api/auth/me", {
    method: "PATCH",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return forwardToCeruleaApis(req, "/api/account", {
    method: "DELETE",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
