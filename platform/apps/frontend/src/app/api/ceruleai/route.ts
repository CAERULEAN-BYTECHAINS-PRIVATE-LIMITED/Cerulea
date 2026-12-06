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
  return forwardToCeruleaApis(req, "/api/ai/describe", {
    method: "POST",
    body: JSON.stringify({ prompt, division }),
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}
