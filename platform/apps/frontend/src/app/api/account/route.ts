export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { eq, inArray } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  users,
  profiles,
  projects,
  drafts,
  smartContracts,
  aiThreads,
  subscriptions,
  userPlanSelections,
  apiKeys,
  apiRequests,
} from '@/db/schema';
import { getSession } from '@/lib/auth';

export async function DELETE() {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const userId = session.user.id;
    const userProjects = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.userId as any, userId));
    const projectIds = userProjects.map((p: any) => p.id).filter(Boolean);

    if (projectIds.length > 0) {
      await db.delete(drafts).where(inArray(drafts.projectId as any, projectIds));
      await db.delete(smartContracts).where(inArray(smartContracts.projectId as any, projectIds));
    }

    await db.delete(apiRequests).where(eq(apiRequests.userId as any, userId));
    await db.delete(apiKeys).where(eq(apiKeys.userId as any, userId));
    await db.delete(aiThreads).where(eq(aiThreads.userId as any, userId));
    await db.delete(subscriptions).where(eq(subscriptions.userId as any, userId));
    await db.delete(userPlanSelections).where(eq(userPlanSelections.userId as any, userId));
    await db.delete(profiles).where(eq(profiles.userId as any, userId));
    await db.delete(projects).where(eq(projects.userId as any, userId));
    await db.delete(users).where(eq(users.id as any, userId));

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
