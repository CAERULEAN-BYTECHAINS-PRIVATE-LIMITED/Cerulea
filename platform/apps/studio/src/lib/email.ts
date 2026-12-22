import { proxyToCeruleaApis } from "./cerulea-apis";

/**
 * Password reset emails are dispatched through Cerulea APIs (`EXT-012`).
 * Studio never imports mail vendor packages directly.
 */
export async function sendPasswordResetEmail(to: string, url: string) {
  const res = await proxyToCeruleaApis("/api/auth/password-reset/send", {
    method: "POST",
    body: JSON.stringify({ to, url }),
  });
  if (!res.ok) {
    throw new Error(res.error || "Failed to dispatch password reset email via Cerulea APIs.");
  }
}
