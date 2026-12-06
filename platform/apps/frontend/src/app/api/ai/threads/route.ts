import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return forwardToCeruleaApis(req, "/api/projects", {
    method: "GET",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return forwardToCeruleaApis(req, "/api/ai/describe", {
    method: "POST",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
