import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { proxyToCeruleaApis } from "@/lib/cerulea-apis";
import { type Division, isDivision } from "@/lib/division";

type WorkspaceRow = {
  id: string;
  name: string;
  application?: string;
  division?: string;
  tier?: string;
};

function readDivisionFromRequest(req: Request): Division | null {
  const url = new URL(req.url);
  const qDiv = url.searchParams.get("division");
  if (isDivision(qDiv)) return qDiv;

  const hDiv = req.headers.get("x-cerulea-division");
  if (isDivision(hDiv)) return hDiv;

  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(/(?:^|;\s*)cerulea_division=([^;]+)/);
  const cDiv = match ? decodeURIComponent(match[1]) : null;
  return isDivision(cDiv) ? cDiv : null;
}

const DIVISION_WORKSPACE_NAME: Record<Division, string> = {
  dapps: "dApps Workspace",
  enterprise: "Enterprise Workspace",
  govt: "Government Workspace",
};

export async function GET(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    ...(session.deviceId ? { "x-cerulea-device": session.deviceId } : {}),
  };

  const res = await proxyToCeruleaApis<{ workspaces?: WorkspaceRow[] } | WorkspaceRow[]>(
    "/api/workspaces",
    { method: "GET", headers },
  );

  if (!res.proxied || !res.ok) {
    return NextResponse.json(
      res.data ?? { error: res.error || "Failed to load workspaces" },
      { status: res.status },
    );
  }

  let list: WorkspaceRow[] = Array.isArray(res.data)
    ? res.data
    : Array.isArray(res.data?.workspaces)
    ? res.data.workspaces
    : [];

  const division = readDivisionFromRequest(req);
  const ensure = new URL(req.url).searchParams.get("ensure") === "1";

  // STU-007: Open a workspace serving the division when none exists
  if (division && ensure && !list.some((w) => (w.application || w.division) === division)) {
    const createRes = await proxyToCeruleaApis<{ workspace?: WorkspaceRow }>(
      "/api/workspaces",
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: DIVISION_WORKSPACE_NAME[division],
          application: division,
        }),
      },
    );
    if (createRes.ok && createRes.data?.workspace) {
      list = [createRes.data.workspace, ...list];
    }
  }

  // STU-007: The workspace that serves a division comes first inside that division
  if (division) {
    list = [...list].sort((a, b) => {
      const aMatch = (a.application || a.division) === division ? 0 : 1;
      const bMatch = (b.application || b.division) === division ? 0 : 1;
      return aMatch - bMatch;
    });
  }

  return NextResponse.json(list, { status: 200 });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const division = readDivisionFromRequest(req);
  const rawBody = await req.json().catch(() => ({}));
  const payload = {
    ...(rawBody && typeof rawBody === "object" ? rawBody : {}),
    ...(division && !(rawBody as { application?: string })?.application
      ? { application: division }
      : {}),
  };

  const res = await proxyToCeruleaApis<{ workspace?: WorkspaceRow }>(
    "/api/workspaces",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        ...(session.deviceId ? { "x-cerulea-device": session.deviceId } : {}),
      },
      body: JSON.stringify(payload),
    },
  );

  if (!res.proxied || !res.ok) {
    return NextResponse.json(
      res.data ?? { error: res.error || "Failed to create workspace" },
      { status: res.status },
    );
  }

  return NextResponse.json(res.data?.workspace ?? res.data, { status: res.status });
}
