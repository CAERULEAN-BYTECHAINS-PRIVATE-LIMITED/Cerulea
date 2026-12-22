import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return forwardToCeruleaApis(req, "/api/auth/recovery-codes", {
    method: "GET",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}

export async function POST(req: Request) {
  const body = await req.text();
  const parsed = body ? JSON.parse(body) : {};
  if (parsed.email && parsed.code) {
    return forwardToCeruleaApis(req, "/api/auth/totp/confirm", {
      method: "POST",
      body,
    });
  }
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return forwardToCeruleaApis(req, "/api/auth/totp/rotate", {
    method: "POST",
    body,
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
