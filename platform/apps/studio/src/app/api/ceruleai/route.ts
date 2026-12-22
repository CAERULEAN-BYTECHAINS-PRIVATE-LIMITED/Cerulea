import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const raw = await req.text();
  const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  const prompt = String(body.message || body.prompt || "").trim();
  if (!prompt) {
    return NextResponse.json({ message: "Message is required" }, { status: 400 });
  }
  const division = body.division === "enterprise" || body.division === "govt" ? body.division : "dapps";
  const action = body.action === "apply" || body.action === "discard" || body.action === "history" ? body.action : "propose";
  const projectId = typeof body.projectId === "string" && body.projectId.trim() ? body.projectId.trim() : undefined;
  const turnId = typeof body.turnId === "string" && body.turnId.trim() ? body.turnId.trim() : undefined;
  return forwardToCeruleaApis(req, "/api/ai/describe", {
    method: "POST",
    body: JSON.stringify({ prompt, division, action, ...(projectId ? { projectId } : {}), ...(turnId ? { turnId } : {}) }),
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
