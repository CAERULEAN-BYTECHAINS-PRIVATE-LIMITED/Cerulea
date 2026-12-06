import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export async function POST(req: Request) {
  const sig = req.headers.get("stripe-signature");
  return forwardToCeruleaApis(req, "/api/billing/webhooks/stripe", {
    method: "POST",
    extraHeaders: sig ? { "stripe-signature": sig } : {},
  });
}
