import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { proxyToCeruleaApis } from "@/lib/cerulea-apis";

export async function GET() {
  const session = await getSession();
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    ...(session.deviceId ? { "x-cerulea-device": session.deviceId } : {}),
  };
  const [projRes, depRes] = await Promise.all([
    proxyToCeruleaApis<{ projects?: unknown[] }>("/api/projects", { method: "GET", headers }),
    proxyToCeruleaApis<{ deployments?: unknown[] }>("/api/deployments", { method: "GET", headers }),
  ]);
  if (!projRes.proxied || !depRes.proxied) {
    return NextResponse.json(
      { ok: false, error: projRes.error || depRes.error || "Cerulea APIs unavailable." },
      { status: 503 }
    );
  }
  return NextResponse.json({
    ok: true,
    projects: projRes.data?.projects ?? [],
    deployments: depRes.data?.deployments ?? [],
  });
}
