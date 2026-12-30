export type DriverMode = 'local' | 'live';

export interface DriverResult {
  ok: boolean;
  mode: DriverMode;
  integrationId: string;
  category: string;
  message: string;
  status?: number;
  deliveryId?: string;
  signature?: string;
  latencyMs: number;
  attempts?: number;
}

export const LIVE_TIMEOUT_MS = 30_000;
export const WEBHOOK_TOLERANCE_SEC = 300; // 5 minutes (API-058)
