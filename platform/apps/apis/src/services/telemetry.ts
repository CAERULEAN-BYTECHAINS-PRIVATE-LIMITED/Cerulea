import type { ApisStore } from '../db/store.js';

/**
 * Cerulea Telemetry Service (API-095, §3.4.12).
 * Collects health samples per deployment, evaluates alert rules, raises alerts,
 * and aggregates deployment-scoped logs without exposing customer records.
 */
export interface HealthSample {
  deploymentId: string;
  recordedAt: string;
  ok: boolean;
  latencyMs: number;
  errorRatePct: number;
}

export interface TelemetryAlert {
  id: string;
  deploymentId: string;
  severity: 'warning' | 'critical';
  rule: string;
  message: string;
  raisedAt: string;
}

export interface DeploymentLogEntry {
  deploymentId: string;
  level: 'info' | 'warn' | 'error';
  source: string;
  message: string;
  timestamp: string;
}

export class TelemetryService {
  private samples = new Map<string, HealthSample[]>();
  private alerts: TelemetryAlert[] = [];
  private logs = new Map<string, DeploymentLogEntry[]>();

  constructor(private readonly store?: ApisStore) {}

  recordSample(sample: HealthSample): TelemetryAlert[] {
    const list = this.samples.get(sample.deploymentId) ?? [];
    list.unshift(sample);
    if (list.length > 200) list.length = 200;
    this.samples.set(sample.deploymentId, list);
    if (this.store) {
      void this.store.insertTelemetrySample({
        id: `smp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        deploymentId: sample.deploymentId,
        recordedAt: sample.recordedAt,
        ok: sample.ok,
        latencyMs: sample.latencyMs,
        errorRatePct: sample.errorRatePct,
      });
    }

    const raised: TelemetryAlert[] = [];
    if (!sample.ok) {
      raised.push({
        id: `alt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        deploymentId: sample.deploymentId,
        severity: 'critical',
        rule: 'health_check_failed',
        message: `Deployment ${sample.deploymentId} failed health probe.`,
        raisedAt: sample.recordedAt,
      });
    } else if (sample.errorRatePct >= 5) {
      raised.push({
        id: `alt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        deploymentId: sample.deploymentId,
        severity: 'warning',
        rule: 'high_error_rate',
        message: `Deployment ${sample.deploymentId} error rate reached ${sample.errorRatePct}%.`,
        raisedAt: sample.recordedAt,
      });
    }
    this.alerts.unshift(...raised);
    if (this.alerts.length > 500) this.alerts.length = 500;
    if (this.store) {
      for (const a of raised) {
        void this.store.insertTelemetryAlert(a);
      }
    }
    return raised;
  }

  getSamples(deploymentId: string): HealthSample[] {
    return this.samples.get(deploymentId) ?? [];
  }

  async getSamplesAsync(deploymentId: string): Promise<HealthSample[]> {
    if (this.store) {
      const rows = await this.store.listTelemetrySamples(deploymentId, 200);
      this.samples.set(deploymentId, rows);
      return rows;
    }
    return this.getSamples(deploymentId);
  }

  listAlerts(deploymentId?: string): TelemetryAlert[] {
    return deploymentId ? this.alerts.filter((a) => a.deploymentId === deploymentId) : [...this.alerts];
  }

  async listAlertsAsync(deploymentId?: string): Promise<TelemetryAlert[]> {
    if (this.store) {
      return this.store.listTelemetryAlerts(deploymentId, 500);
    }
    return this.listAlerts(deploymentId);
  }

  recordLog(entry: Omit<DeploymentLogEntry, 'timestamp'> & { timestamp?: string }): DeploymentLogEntry {
    const full: DeploymentLogEntry = {
      deploymentId: entry.deploymentId,
      level: entry.level,
      source: entry.source,
      message: entry.message,
      timestamp: entry.timestamp ?? new Date().toISOString(),
    };
    const list = this.logs.get(entry.deploymentId) ?? [];
    list.unshift(full);
    if (list.length > 500) list.length = 500;
    this.logs.set(entry.deploymentId, list);
    return full;
  }

  getLogs(deploymentId: string, limit = 100): DeploymentLogEntry[] {
    return (this.logs.get(deploymentId) ?? []).slice(0, limit);
  }

  buildDiagnosticsBundle(params: {
    deploymentId: string;
    status: string;
    blueprintHash: string;
    target: string;
    mode: string;
    auditLines: Array<{ deploymentId?: string; action: string; outcome: string; createdAt: string }>;
  }) {
    const deploymentAuditLines = params.auditLines.filter(
      (line) => !line.deploymentId || line.deploymentId === params.deploymentId
    );
    const runtimeLogs = this.getLogs(params.deploymentId).map((l) => ({
      action: `${l.source}:${l.level}`,
      outcome: l.message,
      createdAt: l.timestamp,
    }));
    return {
      deploymentId: params.deploymentId,
      status: params.status,
      blueprintHash: params.blueprintHash,
      target: params.target,
      mode: params.mode,
      samples: this.getSamples(params.deploymentId).slice(0, 20),
      alerts: this.listAlerts(params.deploymentId),
      logs: [...runtimeLogs, ...deploymentAuditLines],
      note: 'Customer records are excluded from all diagnostics bundles.',
    };
  }
}
