import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const projectId = new URL(req.url).searchParams.get("projectId") || "";
  if (!projectId) return NextResponse.json({ error: "projectId is required" }, { status: 400 });
  return forwardToCeruleaApis(req, `/api/projects/${encodeURIComponent(projectId)}/draft`, {
    method: "GET",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const projectId = new URL(req.url).searchParams.get("projectId") || "";
  if (!projectId) return NextResponse.json({ error: "projectId is required" }, { status: 400 });
  return forwardToCeruleaApis(req, `/api/projects/${encodeURIComponent(projectId)}/draft`, {
    method: "PUT",
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
