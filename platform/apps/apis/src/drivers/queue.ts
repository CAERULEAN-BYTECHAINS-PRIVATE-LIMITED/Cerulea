import { Redis } from 'ioredis';
import { nanoid } from 'nanoid';

export type JobKind = 'deployment' | 'migration' | 'bridge' | 'billing';
export type JobStatus = 'queued' | 'claimed' | 'done' | 'failed';

export interface QueueJob<T = unknown> {
  id: string;
  kind: JobKind;
  payload: T;
  status: JobStatus;
  createdAt: string;
  claimedAt?: string;
  completedAt?: string;
  error?: string;
}

export interface QueueDriver {
  readonly driverName: 'local' | 'redis';
  ping(): Promise<boolean>;
  enqueue<T>(kind: JobKind, payload: T): Promise<QueueJob<T>>;
  claim(kind?: JobKind): Promise<QueueJob | null>;
  markDone(jobId: string): Promise<QueueJob | null>;
  markFailed(jobId: string, error: string): Promise<QueueJob | null>;
  getJob(jobId: string): Promise<QueueJob | null>;
  close(): Promise<void>;
}

/**
 * In-process queue implementing the exact QueueDriver contract for local mode (API-003, API-066).
 */
export class LocalQueueDriver implements QueueDriver {
  readonly driverName = 'local' as const;
  private jobs = new Map<string, QueueJob>();

  async ping(): Promise<boolean> {
    return true;
  }

  async enqueue<T>(kind: JobKind, payload: T): Promise<QueueJob<T>> {
    const job: QueueJob<T> = {
      id: `job_${nanoid(12)}`,
      kind,
      payload,
      status: 'queued',
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(job.id, job);
    return job;
  }

  async claim(kind?: JobKind): Promise<QueueJob | null> {
    for (const job of this.jobs.values()) {
      if (job.status === 'queued' && (!kind || job.kind === kind)) {
        job.status = 'claimed';
        job.claimedAt = new Date().toISOString();
        return job;
      }
    }
    return null;
  }

  async markDone(jobId: string): Promise<QueueJob | null> {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    job.status = 'done';
    job.completedAt = new Date().toISOString();
    return job;
  }

  async markFailed(jobId: string, error: string): Promise<QueueJob | null> {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    job.status = 'failed';
    job.completedAt = new Date().toISOString();
    job.error = error;
    return job;
  }

  async getJob(jobId: string): Promise<QueueJob | null> {
    return this.jobs.get(jobId) ?? null;
  }

  async close(): Promise<void> {
    this.jobs.clear();
  }
}

/**
 * Redis 7 durable queue driver for live mode (API-003, API-066).
 */
export class RedisQueueDriver implements QueueDriver {
  readonly driverName = 'redis' as const;
  private redis: Redis;
  private readonly keyPrefix = 'cerulea:queue:';

  constructor(redisUrl: string) {
    this.redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
    });
  }

  async ping(): Promise<boolean> {
    const res = await this.redis.ping();
    return res === 'PONG';
  }

  async enqueue<T>(kind: JobKind, payload: T): Promise<QueueJob<T>> {
    const job: QueueJob<T> = {
      id: `job_${nanoid(12)}`,
      kind,
      payload,
      status: 'queued',
      createdAt: new Date().toISOString(),
    };
    await this.redis.set(`${this.keyPrefix}job:${job.id}`, JSON.stringify(job));
    await this.redis.rpush(`${this.keyPrefix}pending:${kind}`, job.id);
    await this.redis.rpush(`${this.keyPrefix}pending:all`, job.id);
    return job;
  }

  async claim(kind?: JobKind): Promise<QueueJob | null> {
    const listKey = `${this.keyPrefix}pending:${kind ?? 'all'}`;
    const jobId = await this.redis.lpop(listKey);
    if (!jobId) return null;
    const raw = await this.redis.get(`${this.keyPrefix}job:${jobId}`);
    if (!raw) return null;
    const job = JSON.parse(raw) as QueueJob;
    if (job.status !== 'queued') return this.claim(kind);
    job.status = 'claimed';
    job.claimedAt = new Date().toISOString();
    await this.redis.set(`${this.keyPrefix}job:${job.id}`, JSON.stringify(job));
    return job;
  }

  async markDone(jobId: string): Promise<QueueJob | null> {
    const raw = await this.redis.get(`${this.keyPrefix}job:${jobId}`);
    if (!raw) return null;
    const job = JSON.parse(raw) as QueueJob;
    job.status = 'done';
    job.completedAt = new Date().toISOString();
    await this.redis.set(`${this.keyPrefix}job:${job.id}`, JSON.stringify(job));
    return job;
  }

  async markFailed(jobId: string, error: string): Promise<QueueJob | null> {
    const raw = await this.redis.get(`${this.keyPrefix}job:${jobId}`);
    if (!raw) return null;
    const job = JSON.parse(raw) as QueueJob;
    job.status = 'failed';
    job.completedAt = new Date().toISOString();
    job.error = error;
    await this.redis.set(`${this.keyPrefix}job:${job.id}`, JSON.stringify(job));
    return job;
  }

  async getJob(jobId: string): Promise<QueueJob | null> {
    const raw = await this.redis.get(`${this.keyPrefix}job:${jobId}`);
    return raw ? (JSON.parse(raw) as QueueJob) : null;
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
