// apps/frontend/src/app/api/auth/register/route.ts
import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { users, profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { hashPassword } from "@/lib/passwords";
import { randomUUID } from "crypto";
import { rateLimit, getClientIp } from "@/lib/rateLimit";
import { logAudit } from "@/lib/audit";
import { passwordProblemMessage } from "@/lib/passwordPolicy";
import { emailDomainProblem, formBotSignal, recentSignupsFromIp, SIGNUP_LIMIT_PER_IP_PER_DAY } from "@/lib/abuseGuard";

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(200),
  name: z.string().min(2).max(80),
  company: z.string().optional(),
  role: z.string().optional(),
  website: z.string().optional(),        // hidden trap field; people leave it empty
  formStartedAt: z.number().optional(),  // when the form was opened (ms)
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = rateLimit(`register:${ip}`, 5, 60_000); // 5 registrations per minute per IP
  if (!rl.ok) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } });
  }

  const body = await req.json();
  const parsed = RegisterSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid inputs" }, { status: 400 });

  const email = parsed.data.email.toLowerCase().trim();
  const blocked = (reason: string) =>
    logAudit({ actorEmail: email, action: 'auth.register.blocked', resource: 'user', ip, status: 'failure', metadata: { reason } });

  // Bots: trap field filled, or the form was submitted too fast to be a person.
  // They get a normal-looking success so they learn nothing, but no account is made.
  const bot = formBotSignal(parsed.data);
  if (bot) {
    await blocked(bot);
    return NextResponse.json({ ok: true });
  }

  // Addresses nobody can receive mail at, and throwaway inbox services.
  const domainProblem = emailDomainProblem(email);
  if (domainProblem) {
    await blocked(`email-${domainProblem}`);
    return NextResponse.json({ error: "Please sign up with a real work or personal email address." }, { status: 400 });
  }

  const pwProblem = passwordProblemMessage(parsed.data.password);
  if (pwProblem) return NextResponse.json({ error: pwProblem }, { status: 400 });

  // Durable per-address cap, shared by every server instance.
  if ((await recentSignupsFromIp(ip)) >= SIGNUP_LIMIT_PER_IP_PER_DAY) {
    await blocked('ip-daily-limit');
    return NextResponse.json({ error: "Too many accounts have been created from this network today. Please try again tomorrow." }, { status: 429 });
  }

  const [existing] = await db.select().from(users).where(eq(users.email, email));
  if (existing) return NextResponse.json({ error: "Email already in use" }, { status: 409 });

  const hashed = await hashPassword(parsed.data.password);
  const userId = randomUUID();
  const [newUser] = await db.insert(users)
    .values({ id: userId, email, hashedPassword: hashed, name: parsed.data.name })
    .returning({ id: users.id });

  await db.insert(profiles).values({
    id: randomUUID(),
    userId: newUser.id,
    displayName: parsed.data.name,
    company: parsed.data.company,
    role: parsed.data.role,
  });

  logAudit({ userId: newUser.id, actorEmail: email, action: 'auth.register', resource: 'user', resourceId: newUser.id, ip, status: 'success' });

  return NextResponse.json({ ok: true });
}
