import { forwardToCeruleaApis } from "@/lib/cerulea-apis";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return forwardToCeruleaApis(req, `/api/auth/sessions/${encodeURIComponent(id)}`);
}
