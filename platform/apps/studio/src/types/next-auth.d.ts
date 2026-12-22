import "next-auth";
import "next-auth/jwt";
import type { Division } from "@/lib/division";

declare module "next-auth" {
  interface Session {
    accessToken?: string;
    deviceId?: string;
    user: {
      id: string;
      email: string;
      name?: string | null;
      image?: string | null;
      plan: string;
      divisionPlans?: Partial<Record<Division, string>>;
      role: string;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId: string;
    plan: string;
    divisionPlans?: Partial<Record<Division, string>>;
    role: string;
    accessToken?: string;
    refreshToken?: string;
    deviceId?: string;
  }
}
