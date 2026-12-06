// apps/frontend/src/lib/auth.ts
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { getServerSession } from "next-auth/next";
import { proxyToCeruleaApis } from "@/lib/cerulea-apis";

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
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password || !credentials?.totpCode) {
          return null;
        }
        const deviceId = credentials.deviceId?.trim() || "web-browser";
        const loginRes = await proxyToCeruleaApis<{
          ok?: boolean;
          accessToken?: string;
          refreshToken?: string;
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

        if (!loginRes.proxied || !loginRes.ok || !loginRes.data?.accessToken || !loginRes.data?.user) {
          return null;
        }

        const user = loginRes.data.user;
        const role = user.isOperator ? "operator" : "user";
        return {
          id: user.id,
          email: user.email,
          name: user.name ?? null,
          image: null,
          plan: role === "operator" ? "pro" : "free",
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
        token.role = (user as any).role ?? "user";
        token.accessToken = (user as any).accessToken;
        token.refreshToken = (user as any).refreshToken;
        token.deviceId = (user as any).deviceId;
      }

      if (trigger === "update" && token.accessToken) {
        const subRes = await proxyToCeruleaApis<{ subscription?: { status?: string; tierId?: string } }>(
          "/api/billing/subscription",
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token.accessToken}`,
              ...(token.deviceId ? { "x-cerulea-device": token.deviceId } : {}),
            },
          }
        );
        if (subRes.ok && subRes.data?.subscription?.status === "active") {
          token.plan = subRes.data.subscription.tierId || token.plan;
        }
      }

      return token;
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken;
      session.deviceId = token.deviceId;
      if (session.user) {
        session.user.id = token.userId;
        session.user.plan = token.plan;
        session.user.role = token.role ?? "user";
      }
      return session;
    },
  },
};

export function getSession() {
  return getServerSession(authOptions);
}
