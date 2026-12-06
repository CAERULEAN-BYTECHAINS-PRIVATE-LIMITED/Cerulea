import { NextResponse } from "next/server";

/**
 * Fixed test-account bypasses are disabled per STU-009.
 */
export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      error: "Test-account bypasses are disabled per SRS STU-009. Use operator role authentication.",
    },
    { status: 403 }
  );
}
