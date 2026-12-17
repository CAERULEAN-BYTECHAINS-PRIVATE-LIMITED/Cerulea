import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { proxyToCeruleaApis } from "@/lib/cerulea-apis";

const PLAN_TO_TIER: Record<string, { tierId: string; division: "dapps" | "enterprise" | "govt" }> = {
  "dapp-starter": { tierId: "private_dapps", division: "dapps" },
  "dapp-builder": { tierId: "public_dapps", division: "dapps" },
  "dapp-scale": { tierId: "private_dapps_pro", division: "dapps" },
  developer: { tierId: "private_dapps", division: "dapps" },
  pro: { tierId: "private_dapps_pro", division: "dapps" },
  public_dapps: { tierId: "public_dapps", division: "dapps" },
  private_dapps: { tierId: "private_dapps", division: "dapps" },
  private_dapps_pro: { tierId: "private_dapps_pro", division: "dapps" },
  sme: { tierId: "sme", division: "enterprise" },
  growth: { tierId: "growth", division: "enterprise" },
  enterprise: { tierId: "enterprise", division: "enterprise" },
  government: { tierId: "government", division: "govt" },
};

export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    plan?: string;
    planKey?: string;
    tierId?: string;
    workspaceId?: string;
    returnUrl?: string;
    addOns?: Record<string, number>;
  };

  const mapped =
    (body.tierId && PLAN_TO_TIER[body.tierId]) ||
    (body.planKey && PLAN_TO_TIER[body.planKey]) ||
    (body.plan && PLAN_TO_TIER[body.plan]) ||
    { tierId: "public_dapps", division: "dapps" as const };

  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    ...(session.deviceId ? { "x-cerulea-device": session.deviceId } : {}),
  };

  let workspaceId = body.workspaceId;
  if (!workspaceId) {
    const wsList = await proxyToCeruleaApis<{ workspaces?: Array<{ id: string; division: string }> }>(
      "/api/workspaces",
      { method: "GET", headers }
    );
    workspaceId = wsList.data?.workspaces?.find((w) => w.division === mapped.division)?.id;
  }

  if (!workspaceId) {
    const createdWs = await proxyToCeruleaApis<{ workspace?: { id: string } }>("/api/workspaces", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: `${mapped.division.toUpperCase()} Workspace`,
        division: mapped.division,
        tier: mapped.tierId,
      }),
    });
    workspaceId = createdWs.data?.workspace?.id;
  }

  if (!workspaceId) {
    return NextResponse.json(
      { ok: false, error: { code: "WORKSPACE_REQUIRED", message: "Could not resolve or create a workspace for checkout." } },
      { status: 400 }
    );
  }

  const checkoutRes = await proxyToCeruleaApis<{
    ok?: boolean;
    hostedUrl?: string;
    checkoutUrl?: string;
    error?: { code?: string; message?: string };
  }>("/api/billing/checkout", {
    method: "POST",
    headers,
    body: JSON.stringify({
      workspaceId,
      tierId: mapped.tierId,
      ...(body.addOns ? { addOns: body.addOns } : {}),
    }),
  });

  if (!checkoutRes.ok) {
    return NextResponse.json(
      checkoutRes.data ?? { ok: false, error: { code: "CHECKOUT_FAILED", message: "Failed to start checkout." } },
      { status: checkoutRes.status }
    );
  }

  const successRedirect = body.returnUrl && body.returnUrl.startsWith("/")
    ? body.returnUrl
    : "/pricing/success";

  return NextResponse.json(
    {
      ...checkoutRes.data,
      url: checkoutRes.data?.hostedUrl || checkoutRes.data?.checkoutUrl || successRedirect,
    },
    { status: 200 }
  );
}
