// apps/frontend/src/lib/auth.ts
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { getServerSession } from "next-auth/next";
import { proxyToCeruleaApis } from "@/lib/cerulea-apis";
import { isDivision, type Division } from "@/lib/division";

function isJwtExpiringSoon(jwt: string): boolean {
  try {
    const parts = jwt.split(".");
    if (parts.length !== 3) return true;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { exp?: number };
    if (typeof payload.exp !== "number") return false;
    return Date.now() >= payload.exp * 1000 - 30_000;
  } catch {
    return true;
  }
}

const inflightRefreshes = new Map<string, Promise<{ accessToken: string; refreshToken: string } | null>>();

async function refreshSessionTokens(
  refreshToken: string,
  deviceId?: string
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const existing = inflightRefreshes.get(refreshToken);
  if (existing) return existing;

  const p = (async () => {
    try {
      const res = await proxyToCeruleaApis<{ ok?: boolean; accessToken?: string; refreshToken?: string }>(
        "/api/auth/refresh",
        {
          method: "POST",
          headers: deviceId ? { "x-cerulea-device": deviceId } : {},
          body: JSON.stringify({ refreshToken, ...(deviceId ? { deviceId } : {}) }),
        }
      );
      if (res.ok && res.data?.accessToken && res.data?.refreshToken) {
        return { accessToken: res.data.accessToken, refreshToken: res.data.refreshToken };
      }
      return null;
    } finally {
      setTimeout(() => inflightRefreshes.delete(refreshToken), 120_000);
    }
  })();

  inflightRefreshes.set(refreshToken, p);
  return p;
}

async function resolveActivePlans(
  accessToken: string,
  deviceId?: string
): Promise<{ plan: string; divisionPlans: Partial<Record<Division, string>> }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    ...(deviceId ? { "x-cerulea-device": deviceId } : {}),
  };
  const wsRes = await proxyToCeruleaApis<{
    workspaces?: Array<{ id: string; tier?: string; application?: string; division?: string }>;
  }>("/api/workspaces", { method: "GET", headers });
  const workspaces = wsRes.data?.workspaces ?? [];
  const divisionPlans: Partial<Record<Division, string>> = {};
  let primaryPlan = "free";

  for (const ws of workspaces) {
    const subRes = await proxyToCeruleaApis<{ subscription?: { status?: string; tierId?: string; division?: string } }>(
      `/api/billing/subscription?workspaceId=${encodeURIComponent(ws.id)}`,
      { method: "GET", headers }
    );
    const subStatus = subRes.data?.subscription?.status;
    if (subRes.ok && (subStatus === "active" || subStatus === "trialing" || subStatus === "paid")) {
      const tier = subRes.data?.subscription?.tierId || ws.tier || "public_dapps";
      if (primaryPlan === "free" && tier !== "free") primaryPlan = tier;
      const rawDiv = subRes.data?.subscription?.division || ws.application || ws.division;
      if (isDivision(rawDiv)) {
        divisionPlans[rawDiv] = tier;
      }
    } else if (ws.tier && ws.tier !== "free") {
      if (primaryPlan === "free") primaryPlan = ws.tier;
      const rawDiv = ws.application || ws.division;
      if (isDivision(rawDiv)) {
        divisionPlans[rawDiv] = ws.tier;
      }
    }
  }
  return { plan: primaryPlan, divisionPlans };
}

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },

  pages: {
    signIn: "/auth/login",
    signOut: "/auth/login",
    error: "/auth/login",
  },

  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-next-auth.session-token"
          : "next-auth.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax" as const,
        path: "/",
        secure: process.env.NODE_ENV === "production",
        ...(process.env.AUTH_COOKIE_DOMAIN
          ? { domain: process.env.AUTH_COOKIE_DOMAIN }
          : {}),
      },
    },
  },

  providers: [
    CredentialsProvider({
      name: "Email, Password & 2FA",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        totpCode: { label: "2FA Code", type: "text" },
        deviceId: { label: "Device ID", type: "text" },
        accessToken: { label: "Access Token", type: "text" },
        refreshToken: { label: "Refresh Token", type: "text" },
        userId: { label: "User ID", type: "text" },
      },
      async authorize(credentials) {
        const deviceId = credentials?.deviceId?.trim() || "web-browser";
        if (credentials?.accessToken) {
          const meRes = await proxyToCeruleaApis<{
            ok?: boolean;
            account?: { email?: string; name?: string | null; isOperator?: boolean };
          }>("/api/auth/me", {
            method: "GET",
            headers: {
              Authorization: `Bearer ${credentials.accessToken}`,
              "x-cerulea-device": deviceId,
            },
          });
          if (!meRes.proxied || !meRes.ok || !meRes.data?.account?.email) {
            return null;
          }
          const acc = meRes.data.account;
          const role = acc.isOperator ? "operator" : "user";
          const resolved =
            role === "operator"
              ? { plan: "pro", divisionPlans: { dapps: "pro", enterprise: "enterprise", govt: "government" } as Partial<Record<Division, string>> }
              : await resolveActivePlans(credentials.accessToken, deviceId);
          return {
            id: credentials.userId || acc.email,
            email: acc.email,
            name: acc.name ?? null,
            image: null,
            plan: resolved.plan,
            divisionPlans: resolved.divisionPlans,
            role,
            accessToken: credentials.accessToken,
            refreshToken: credentials.refreshToken,
            deviceId,
          } as any;
        }

        if (!credentials?.email || !credentials?.password || !credentials?.totpCode) {
          throw new Error("Enter your email, password, and 6-digit authenticator code.");
        }
        const loginRes = await proxyToCeruleaApis<{
          ok?: boolean;
          accessToken?: string;
          refreshToken?: string;
          error?: { code?: string; message?: string } | string;
          user?: { id: string; email: string; name?: string | null; isOperator?: boolean };
        }>("/api/auth/login", {
          method: "POST",
          headers: { "x-cerulea-device": deviceId },
          body: JSON.stringify({
            email: credentials.email.toLowerCase().trim(),
            password: credentials.password,
            totpCode: credentials.totpCode.trim(),
            deviceId,
          }),
        });

        if (!loginRes.proxied) {
          throw new Error("Cerulea APIs is unreachable on port 4000. Start platform/apps/apis and retry.");
        }
        if (!loginRes.ok || !loginRes.data?.accessToken || !loginRes.data?.user) {
          const msg =
            typeof loginRes.data?.error === "string"
              ? loginRes.data.error
              : loginRes.data?.error?.message || loginRes.error || "Invalid email, password, or authenticator code.";
          throw new Error(msg);
        }

        const user = loginRes.data.user;
        const role = user.isOperator ? "operator" : "user";
        const resolved =
          role === "operator"
            ? { plan: "pro", divisionPlans: { dapps: "pro", enterprise: "enterprise", govt: "government" } as Partial<Record<Division, string>> }
            : await resolveActivePlans(loginRes.data.accessToken, deviceId);
        return {
          id: user.id,
          email: user.email,
          name: user.name ?? null,
          image: null,
          plan: resolved.plan,
          divisionPlans: resolved.divisionPlans,
          role,
          accessToken: loginRes.data.accessToken,
          refreshToken: loginRes.data.refreshToken,
          deviceId,
        } as any;
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.userId = (user as any).id;
        token.plan = (user as any).plan ?? "free";
        token.divisionPlans = (user as any).divisionPlans ?? {};
        token.role = (user as any).role ?? "user";
        token.accessToken = (user as any).accessToken;
        token.refreshToken = (user as any).refreshToken;
        token.deviceId = (user as any).deviceId;
      }

      if (token.accessToken && token.refreshToken && isJwtExpiringSoon(token.accessToken)) {
        const refreshed = await refreshSessionTokens(token.refreshToken, token.deviceId);
        if (refreshed) {
          token.accessToken = refreshed.accessToken;
          token.refreshToken = refreshed.refreshToken;
        } else {
          token.accessToken = undefined;
          token.refreshToken = undefined;
        }
      }

      if (trigger === "update" && token.accessToken) {
        const resolved = await resolveActivePlans(token.accessToken, token.deviceId);
        if (resolved.plan !== "free") {
          token.plan = resolved.plan;
        }
        token.divisionPlans = { ...(token.divisionPlans ?? {}), ...resolved.divisionPlans };
      }

      return token;
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken;
      session.deviceId = token.deviceId;
      if (session.user) {
        session.user.id = token.userId;
        session.user.plan = token.plan;
        session.user.divisionPlans = token.divisionPlans;
        session.user.role = token.role ?? "user";
      }
      return session;
    },
  },
};

export function getSession() {
  return getServerSession(authOptions);
}
