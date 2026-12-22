import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { forwardToCeruleaApis } from "@/lib/cerulea-apis";
import { isDivision } from "@/lib/division";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const rawDiv = url.searchParams.get("division");
  const target = isDivision(rawDiv) ? `/api/projects?division=${encodeURIComponent(rawDiv)}` : "/api/projects";
  return forwardToCeruleaApis(req, target, {
    method: "GET",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return forwardToCeruleaApis(req, "/api/projects", {
    method: "POST",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
