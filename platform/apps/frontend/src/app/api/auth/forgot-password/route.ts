import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function POST(req: Request) {
  return forwardToCeruleaApis(req, "/api/auth/forgot-password");
}
