import { Redis } from 'ioredis';
import { nanoid } from 'nanoid';

export type JobKind = 'deployment' | 'migration' | 'bridge' | 'billing';
export type JobStatus = 'queued' | 'claimed' | 'done' | 'failed';

export const ALL_JOB_KINDS: readonly JobKind[] = ['deployment', 'migration', 'bridge', 'billing'];

export interface EnqueueOptions {
  /** Deduplicates retries for the same logical operation. */
  idempotencyKey?: string;
  /** Maximum delivery attempts before dead-lettering (defaults to 3). */
  maxAttempts?: number;
  /** Base exponential backoff delay in milliseconds (defaults to 1000). */
  baseBackoffMs?: number;
}

export interface MarkFailedOptions {
  /** When true, re-queues the job with exponential backoff if attempts < maxAttempts. */
  retry?: boolean;
}

export interface QueueJob<T = unknown> {
  id: string;
  kind: JobKind;
  payload: T;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  baseBackoffMs: number;
  idempotencyKey?: string;
  createdAt: string;
  claimedAt?: string;
  leaseUntil?: string;
  nextAttemptAt?: string;
  completedAt?: string;
  deadLetteredAt?: string;
  error?: string;
}

export interface QueueStats {
  pending: Record<JobKind, number>;
  processing: Record<JobKind, number>;
  deadLetter: Record<JobKind, number>;
}

export interface QueueDriver {
  readonly driverName: 'local' | 'redis';
  ping(): Promise<boolean>;
  enqueue<T>(kind: JobKind, payload: T, options?: EnqueueOptions): Promise<QueueJob<T>>;
  claim(kind?: JobKind): Promise<QueueJob | null>;
  markDone(jobId: string): Promise<QueueJob | null>;
  markFailed(jobId: string, error: string, options?: MarkFailedOptions): Promise<QueueJob | null>;
  requeueExpired(nowMs?: number): Promise<number>;
  getJob(jobId: string): Promise<QueueJob | null>;
  getStats(): Promise<QueueStats>;
  close(): Promise<void>;
}

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_BACKOFF_MS = 1_000;
const DEFAULT_VISIBILITY_TIMEOUT_MS = 60_000;
const DONE_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const FAILED_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60; // 24 hours

function computeBackoffMs(baseMs: number, attempts: number): number {
  const exp = Math.max(0, attempts - 1);
  return Math.min(baseMs * Math.pow(2, exp), 5 * 60_000);
}

function emptyCounts(): Record<JobKind, number> {
  return { deployment: 0, migration: 0, bridge: 0, billing: 0 };
}

/**
 * In-process queue implementing the exact QueueDriver contract for local mode (API-003, API-066).
 * Supports idempotency keys, visibility timeouts, retries with exponential backoff, and DLQ tracking.
 */
export class LocalQueueDriver implements QueueDriver {
  readonly driverName = 'local' as const;
  private jobs = new Map<string, QueueJob>();
  private idempotency = new Map<string, string>();
  private deadLetters: Record<JobKind, string[]> = {
    deployment: [],
    migration: [],
    bridge: [],
    billing: [],
  };
  private readonly visibilityTimeoutMs: number;

  constructor(options?: { visibilityTimeoutMs?: number }) {
    this.visibilityTimeoutMs = options?.visibilityTimeoutMs ?? DEFAULT_VISIBILITY_TIMEOUT_MS;
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async enqueue<T>(kind: JobKind, payload: T, options?: EnqueueOptions): Promise<QueueJob<T>> {
    if (options?.idempotencyKey) {
      const existingId = this.idempotency.get(options.idempotencyKey);
      if (existingId) {
        const existing = this.jobs.get(existingId) as QueueJob<T> | undefined;
        if (existing) return existing;
      }
    }

    const job: QueueJob<T> = {
      id: `job_${nanoid(12)}`,
      kind,
      payload,
      status: 'queued',
      attempts: 0,
      maxAttempts: Math.max(1, options?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS),
      baseBackoffMs: Math.max(1, options?.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS),
      ...(options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(job.id, job);
    if (options?.idempotencyKey) {
      this.idempotency.set(options.idempotencyKey, job.id);
    }
    return job;
  }

  async claim(kind?: JobKind): Promise<QueueJob | null> {
    const now = Date.now();
    for (const job of this.jobs.values()) {
      if (job.status !== 'queued') continue;
      if (kind && job.kind !== kind) continue;
      if (job.nextAttemptAt && Date.parse(job.nextAttemptAt) > now) continue;

      job.status = 'claimed';
      job.attempts += 1;
      job.claimedAt = new Date(now).toISOString();
      job.leaseUntil = new Date(now + this.visibilityTimeoutMs).toISOString();
      return job;
    }
    return null;
  }

  async markDone(jobId: string): Promise<QueueJob | null> {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    job.status = 'done';
    job.completedAt = new Date().toISOString();
    job.leaseUntil = undefined;
    job.nextAttemptAt = undefined;
    return job;
  }

  async markFailed(jobId: string, error: string, options?: MarkFailedOptions): Promise<QueueJob | null> {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    const now = Date.now();
    job.error = error;
    job.leaseUntil = undefined;

    if (options?.retry && job.attempts < job.maxAttempts) {
      const backoffMs = computeBackoffMs(job.baseBackoffMs, job.attempts);
      job.status = 'queued';
      job.nextAttemptAt = new Date(now + backoffMs).toISOString();
      return job;
    }

    job.status = 'failed';
    job.completedAt = new Date(now).toISOString();
    job.deadLetteredAt = job.completedAt;
    this.deadLetters[job.kind].push(job.id);
    return job;
  }

  async requeueExpired(nowMs = Date.now()): Promise<number> {
    let recovered = 0;
    for (const job of this.jobs.values()) {
      if (job.status !== 'claimed' || !job.leaseUntil) continue;
      if (Date.parse(job.leaseUntil) > nowMs) continue;

      if (job.attempts < job.maxAttempts) {
        job.status = 'queued';
        job.leaseUntil = undefined;
        job.nextAttemptAt = undefined;
        recovered += 1;
      } else {
        job.status = 'failed';
        job.completedAt = new Date(nowMs).toISOString();
        job.deadLetteredAt = job.completedAt;
        job.leaseUntil = undefined;
        job.error = job.error ?? 'Job lease expired after reaching maximum attempts.';
        this.deadLetters[job.kind].push(job.id);
        recovered += 1;
      }
    }
    return recovered;
  }

  async getJob(jobId: string): Promise<QueueJob | null> {
    return this.jobs.get(jobId) ?? null;
  }

  async getStats(): Promise<QueueStats> {
    const pending = emptyCounts();
    const processing = emptyCounts();
    const deadLetter = emptyCounts();
    for (const job of this.jobs.values()) {
      if (job.status === 'queued') pending[job.kind] += 1;
      else if (job.status === 'claimed') processing[job.kind] += 1;
    }
    for (const kind of ALL_JOB_KINDS) {
      deadLetter[kind] = this.deadLetters[kind].length;
    }
    return { pending, processing, deadLetter };
  }

  async close(): Promise<void> {
    this.jobs.clear();
    this.idempotency.clear();
    for (const kind of ALL_JOB_KINDS) this.deadLetters[kind] = [];
  }
}

/**
 * Redis 7 durable queue driver for live mode (API-003, API-066).
 * Uses a single queue per JobKind (no duplicate pending:all drift),
 * atomic LMOVE into a processing list with visibility timeouts,
 * idempotency keys, exponential backoff retries, DLQ, and TTL retention.
 */
export class RedisQueueDriver implements QueueDriver {
  readonly driverName = 'redis' as const;
  private redis: Redis;
  private readonly keyPrefix = 'cerulea:queue:';
  private readonly visibilityTimeoutMs: number;
  private readonly doneTtlSeconds: number;
  private readonly failedTtlSeconds: number;

  constructor(
    redisUrl: string,
    options?: {
      visibilityTimeoutMs?: number;
      doneTtlSeconds?: number;
      failedTtlSeconds?: number;
    }
  ) {
    this.redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
    });
    this.visibilityTimeoutMs = options?.visibilityTimeoutMs ?? DEFAULT_VISIBILITY_TIMEOUT_MS;
    this.doneTtlSeconds = options?.doneTtlSeconds ?? DONE_TTL_SECONDS;
    this.failedTtlSeconds = options?.failedTtlSeconds ?? FAILED_TTL_SECONDS;
  }

  private jobKey(jobId: string): string {
    return `${this.keyPrefix}job:${jobId}`;
  }

  private pendingKey(kind: JobKind): string {
    return `${this.keyPrefix}pending:${kind}`;
  }

  private processingKey(kind: JobKind): string {
    return `${this.keyPrefix}processing:${kind}`;
  }

  private dlqKey(kind: JobKind): string {
    return `${this.keyPrefix}dlq:${kind}`;
  }

  private idempotencyKey(key: string): string {
    return `${this.keyPrefix}idem:${key}`;
  }

  private async setJob(job: QueueJob, ttlSeconds?: number): Promise<void> {
    const serialized = JSON.stringify(job);
    if (ttlSeconds && ttlSeconds > 0) {
      await this.redis.set(this.jobKey(job.id), serialized, 'EX', ttlSeconds);
    } else {
      await this.redis.set(this.jobKey(job.id), serialized);
    }
  }

  private async removeFromProcessing(kind: JobKind, jobId: string): Promise<void> {
    if (typeof this.redis.lrem === 'function') {
      await this.redis.lrem(this.processingKey(kind), 0, jobId);
    }
  }

  async ping(): Promise<boolean> {
    const res = await this.redis.ping();
    return res === 'PONG';
  }

  async enqueue<T>(kind: JobKind, payload: T, options?: EnqueueOptions): Promise<QueueJob<T>> {
    if (options?.idempotencyKey) {
      const existingId = await this.redis.get(this.idempotencyKey(options.idempotencyKey));
      if (existingId) {
        const existing = await this.getJob(existingId);
        if (existing) return existing as QueueJob<T>;
      }
    }

    const job: QueueJob<T> = {
      id: `job_${nanoid(12)}`,
      kind,
      payload,
      status: 'queued',
      attempts: 0,
      maxAttempts: Math.max(1, options?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS),
      baseBackoffMs: Math.max(1, options?.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS),
      ...(options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
      createdAt: new Date().toISOString(),
    };

    if (options?.idempotencyKey) {
      const claimed = await this.redis.set(
        this.idempotencyKey(options.idempotencyKey),
        job.id,
        'EX',
        IDEMPOTENCY_TTL_SECONDS,
        'NX'
      );
      if (claimed !== 'OK') {
        const winnerId = await this.redis.get(this.idempotencyKey(options.idempotencyKey));
        if (winnerId) {
          const winner = await this.getJob(winnerId);
          if (winner) return winner as QueueJob<T>;
        }
      }
    }

    await this.setJob(job);
    await this.redis.rpush(this.pendingKey(kind), job.id);
    return job;
  }

  private async claimFromKind(kind: JobKind): Promise<QueueJob | null> {
    const pending = this.pendingKey(kind);
    const processing = this.processingKey(kind);
    const now = Date.now();
    const maxScan = 50;

    for (let i = 0; i < maxScan; i++) {
      const jobId =
        typeof this.redis.lmove === 'function'
          ? await this.redis.lmove(pending, processing, 'LEFT', 'RIGHT')
          : await this.redis.lpop(pending);
      if (!jobId) return null;

      const raw = await this.redis.get(this.jobKey(jobId));
      if (!raw) {
        await this.removeFromProcessing(kind, jobId);
        continue;
      }

      const job = JSON.parse(raw) as QueueJob;
      if (job.status !== 'queued') {
        await this.removeFromProcessing(kind, jobId);
        continue;
      }

      if (job.nextAttemptAt && Date.parse(job.nextAttemptAt) > now) {
        // Not yet ready for retry; move back to tail of pending queue
        await this.removeFromProcessing(kind, jobId);
        await this.redis.rpush(pending, jobId);
        return null;
      }

      job.status = 'claimed';
      job.attempts = (job.attempts ?? 0) + 1;
      job.claimedAt = new Date(now).toISOString();
      job.leaseUntil = new Date(now + this.visibilityTimeoutMs).toISOString();
      await this.setJob(job);
      return job;
    }
    return null;
  }

  async claim(kind?: JobKind): Promise<QueueJob | null> {
    if (kind) return this.claimFromKind(kind);
    for (const k of ALL_JOB_KINDS) {
      const job = await this.claimFromKind(k);
      if (job) return job;
    }
    return null;
  }

  async markDone(jobId: string): Promise<QueueJob | null> {
    const raw = await this.redis.get(this.jobKey(jobId));
    if (!raw) return null;
    const job = JSON.parse(raw) as QueueJob;
    job.status = 'done';
    job.completedAt = new Date().toISOString();
    job.leaseUntil = undefined;
    job.nextAttemptAt = undefined;
    await this.removeFromProcessing(job.kind, job.id);
    await this.setJob(job, this.doneTtlSeconds);
    return job;
  }

  async markFailed(jobId: string, error: string, options?: MarkFailedOptions): Promise<QueueJob | null> {
    const raw = await this.redis.get(this.jobKey(jobId));
    if (!raw) return null;
    const job = JSON.parse(raw) as QueueJob;
    const now = Date.now();
    job.error = error;
    job.leaseUntil = undefined;
    await this.removeFromProcessing(job.kind, job.id);

    const maxAttempts = job.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    const attempts = job.attempts ?? 1;
    if (options?.retry && attempts < maxAttempts) {
      const backoffMs = computeBackoffMs(job.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS, attempts);
      job.status = 'queued';
      job.nextAttemptAt = new Date(now + backoffMs).toISOString();
      await this.setJob(job);
      await this.redis.rpush(this.pendingKey(job.kind), job.id);
      return job;
    }

    job.status = 'failed';
    job.completedAt = new Date(now).toISOString();
    job.deadLetteredAt = job.completedAt;
    await this.setJob(job, this.failedTtlSeconds);
    await this.redis.rpush(this.dlqKey(job.kind), job.id);
    return job;
  }

  async requeueExpired(nowMs = Date.now()): Promise<number> {
    let recovered = 0;
    for (const kind of ALL_JOB_KINDS) {
      const ids =
        typeof this.redis.lrange === 'function'
          ? await this.redis.lrange(this.processingKey(kind), 0, -1)
          : [];
      for (const jobId of ids) {
        const raw = await this.redis.get(this.jobKey(jobId));
        if (!raw) {
          await this.removeFromProcessing(kind, jobId);
          continue;
        }
        const job = JSON.parse(raw) as QueueJob;
        if (job.status !== 'claimed' || !job.leaseUntil) {
          await this.removeFromProcessing(kind, jobId);
          continue;
        }
        if (Date.parse(job.leaseUntil) > nowMs) continue;

        await this.removeFromProcessing(kind, jobId);
        const maxAttempts = job.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
        const attempts = job.attempts ?? 1;
        if (attempts < maxAttempts) {
          job.status = 'queued';
          job.leaseUntil = undefined;
          job.nextAttemptAt = undefined;
          await this.setJob(job);
          await this.redis.rpush(this.pendingKey(kind), job.id);
        } else {
          job.status = 'failed';
          job.completedAt = new Date(nowMs).toISOString();
          job.deadLetteredAt = job.completedAt;
          job.leaseUntil = undefined;
          job.error = job.error ?? 'Job lease expired after reaching maximum attempts.';
          await this.setJob(job, this.failedTtlSeconds);
          await this.redis.rpush(this.dlqKey(kind), job.id);
        }
        recovered += 1;
      }
    }
    return recovered;
  }

  async getJob(jobId: string): Promise<QueueJob | null> {
    const raw = await this.redis.get(this.jobKey(jobId));
    return raw ? (JSON.parse(raw) as QueueJob) : null;
  }

  async getStats(): Promise<QueueStats> {
    const pending = emptyCounts();
    const processing = emptyCounts();
    const deadLetter = emptyCounts();
    for (const kind of ALL_JOB_KINDS) {
      if (typeof this.redis.llen === 'function') {
        pending[kind] = await this.redis.llen(this.pendingKey(kind));
        processing[kind] = await this.redis.llen(this.processingKey(kind));
        deadLetter[kind] = await this.redis.llen(this.dlqKey(kind));
      }
    }
    return { pending, processing, deadLetter };
  }

  async close(): Promise<void> {
    await this.redis.quit();
  }
}

export function createQueueDriver(mode: 'local' | 'live', redisUrl: string | null): QueueDriver {
  if (mode === 'live') {
    if (!redisUrl) {
      throw new Error('Live queue driver requires REDIS_URL.');
    }
    return new RedisQueueDriver(redisUrl);
  }
  return new LocalQueueDriver();
}
