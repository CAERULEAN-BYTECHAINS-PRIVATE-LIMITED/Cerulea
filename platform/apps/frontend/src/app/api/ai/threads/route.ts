import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(req.url);
  const projectId = url.searchParams.get("projectId")?.trim();
  if (projectId) {
    return forwardToCeruleaApis(req, "/api/ai/describe", {
      method: "POST",
      body: JSON.stringify({ action: "history", projectId }),
      accessToken: session.accessToken,
      deviceId: session.deviceId,
    });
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

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(req.url);
  const rawBody = (await req.json().catch(() => ({}))) as {
    projectId?: string;
    turnId?: string;
  };
  const projectId = (rawBody.projectId || url.searchParams.get("projectId") || "").trim();
  const turnId = (rawBody.turnId || url.searchParams.get("turnId") || "").trim();
  if (!projectId || !turnId) {
    return NextResponse.json(
      { error: "projectId and turnId are required to delete a thread." },
      { status: 400 }
    );
  }
  return forwardToCeruleaApis(req, "/api/ai/describe", {
    method: "POST",
    body: JSON.stringify({ action: "discard", projectId, turnId }),
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
