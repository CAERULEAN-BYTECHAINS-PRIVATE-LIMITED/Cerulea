import crypto from 'node:crypto';
import type { ApisStore } from '../db/store.js';
import type { KeyCustodyDriver } from '../drivers/integrations.js';
import { CATALOGUE_ADDONS, CATALOGUE_TIERS } from '../drivers/payments.js';

export interface EffectiveEntitlement {
  tierId: string;
  tierName: string;
  division: string;
  isOperator: boolean;
  limits: Record<string, number>;
  features: string[];
}

export interface LicenceAttestation {
  domain: 'cerulea.licence.v1';
  deploymentId: string;
  tierId: string;
  sequence: number;
  nonce: string;
  issuedAt: string;
  expiresAt: string;
  publicKeyHex: string;
  signatureHex: string;
}

const MAX_LICENCE_DAYS = 366;

export class LicensingService {
  private sequences = new Map<string, number>();
  private suspended = new Set<string>();
  private usage = new Map<
    string,
    { transactions: number; requests: number; storageMb: number; seats: number; validators: number }
  >();

  constructor(
    private readonly custody: KeyCustodyDriver,
    private readonly store?: ApisStore
  ) {}

  async hydrate(): Promise<void> {
    // Normalized SQL tables (licence_state, tenant_usage) are queried directly via ApisStore.
  }

  resolveEntitlement(
    tierId: string,
    ownedAddOns: Record<string, number> = {},
    isOperator = false
  ): EffectiveEntitlement {
    if (isOperator) {
      return {
        tierId: 'operator',
        tierName: 'Cerulea Operator',
        division: 'all',
        isOperator: true,
        limits: {
          validators: 1000,
          seats: -1,
          projects: -1,
          storageGb: 100_000,
          transactionsPerMonth: -1,
          auditRetentionDays: -1,
          accessKeys: 1000,
          aiAnswersPerMonth: -1,
        },
        features: ['all'],
      };
    }

    const tier = CATALOGUE_TIERS.find((t) => t.id === tierId) ?? CATALOGUE_TIERS[0];
    const limits: Record<string, number> = { ...tier.limits };
    const features = new Set<string>(tier.features);

    for (const [addOnId, qty] of Object.entries(ownedAddOns)) {
      const def = CATALOGUE_ADDONS.find((a) => a.id === addOnId);
      if (!def || !def.eligibleTiers.includes(tier.id) || qty <= 0) continue;
      const bounded = Math.min(qty, def.maxQuantity);
      if (typeof limits[def.grantKey] === 'number' && limits[def.grantKey] >= 0) {
        limits[def.grantKey] += bounded * def.unitValue;
      } else if (limits[def.grantKey] === undefined) {
        limits[def.grantKey] = bounded * def.unitValue;
      }
      features.add(def.grantKey);
    }

    return {
      tierId: tier.id,
      tierName: tier.name,
      division: tier.division,
      isOperator: false,
      limits,
      features: Array.from(features),
    };
  }

  /**
   * Issues an ed25519-signed licence attestation bounded to at most 366 days (API-050, SEC-020).
   */
  async issueAttestation(
    deploymentId: string,
    tierId: string,
    durationDays = 365
  ): Promise<LicenceAttestation> {
    if (durationDays < 1 || durationDays > MAX_LICENCE_DAYS) {
      throw new Error(`Licence duration must be between 1 and ${MAX_LICENCE_DAYS} days.`);
    }
    const seq = this.store
      ? await this.store.incrementLicenceSequence(deploymentId)
      : (this.sequences.get(deploymentId) ?? 0) + 1;
    this.sequences.set(deploymentId, seq);

    const now = new Date();
    const expires = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
    const nonce = crypto.randomBytes(16).toString('hex');
    const { publicKeyHex } = await this.custody.ensureKey('licence-issuer');

    const payloadObj = {
      domain: 'cerulea.licence.v1',
      deploymentId,
      tierId,
      sequence: seq,
      nonce,
      issuedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    };
    const signatureHex = await this.custody.sign(
      'licence-issuer',
      Buffer.from(JSON.stringify(payloadObj))
    );

    return {
      ...payloadObj,
      domain: 'cerulea.licence.v1',
      publicKeyHex,
      signatureHex,
    };
  }

  recordUsage(
    tenantId: string,
    delta: Partial<{ transactions: number; requests: number; storageMb: number; seats: number; validators: number }>
  ) {
    const cur = this.usage.get(tenantId) ?? {
      transactions: 0,
      requests: 0,
      storageMb: 0,
      seats: 1,
      validators: 3,
    };
    if (delta.transactions) cur.transactions += delta.transactions;
    if (delta.requests) cur.requests += delta.requests;
    if (delta.storageMb !== undefined) cur.storageMb = delta.storageMb;
    if (delta.seats !== undefined) cur.seats = delta.seats;
    if (delta.validators !== undefined) cur.validators = delta.validators;
    this.usage.set(tenantId, cur);
    if (this.store) {
      void this.store.recordTenantUsage(tenantId, delta);
    }
    return cur;
  }

  suspendDeployment(deploymentId: string) {
    this.suspended.add(deploymentId);
    if (this.store) {
      void this.store.setDeploymentSuspended(deploymentId, true);
    }
  }

  resumeDeployment(deploymentId: string) {
    this.suspended.delete(deploymentId);
    if (this.store) {
      void this.store.setDeploymentSuspended(deploymentId, false);
    }
  }

  isSuspended(deploymentId: string): boolean {
    return this.suspended.has(deploymentId);
  }

  async isSuspendedAsync(deploymentId: string): Promise<boolean> {
    if (this.store) {
      const suspended = await this.store.isDeploymentSuspended(deploymentId);
      if (suspended) this.suspended.add(deploymentId);
      else this.suspended.delete(deploymentId);
      return suspended;
    }
    return this.suspended.has(deploymentId);
  }

  getUsage(tenantId: string) {
    return (
      this.usage.get(tenantId) ?? {
        transactions: 0,
        requests: 0,
        storageMb: 0,
        seats: 1,
        validators: 3,
      }
    );
  }

  async getUsageAsync(tenantId: string) {
    if (this.store) {
      const row = await this.store.getTenantUsage(tenantId);
      this.usage.set(tenantId, row);
      return row;
    }
    return this.getUsage(tenantId);
  }

  /**
   * API-063: Apply concrete deployment/limit provisioning for every paid tier and
   * catalogue add-on grantKey. Throws on unknown add-on keys so no action is marked
   * done without executing its work.
   */
  async applyProvisioningActions(params: {
    workspaceId: string;
    tierId: string;
    addOns?: Record<string, number>;
  }): Promise<{
    workspaceId: string;
    entitlement: EffectiveEntitlement;
    appliedActions: Array<{ addOnId: string; grantKey: string; delta: number }>;
  }> {
    const addOns = params.addOns ?? {};
    const appliedActions: Array<{ addOnId: string; grantKey: string; delta: number }> = [];
    for (const [addOnId, rawQty] of Object.entries(addOns)) {
      const qty = Math.max(0, Math.floor(rawQty));
      if (qty === 0) continue;
      const def = CATALOGUE_ADDONS.find((a) => a.id === addOnId);
      if (!def) {
        throw new Error(`Unknown provisioning action for add-on "${addOnId}".`);
      }
      const bounded = Math.min(qty, def.maxQuantity);
      appliedActions.push({
        addOnId: def.id,
        grantKey: def.grantKey,
        delta: bounded * def.unitValue,
      });
    }
    const entitlement = this.resolveEntitlement(params.tierId, addOns);
    if (this.store) {
      await this.store.setStateJson(`provisioned:${params.workspaceId}`, {
        tierId: entitlement.tierId,
        limits: entitlement.limits,
        features: entitlement.features,
        appliedActions,
        provisionedAt: new Date().toISOString(),
      });
    }
    return {
      workspaceId: params.workspaceId,
      entitlement,
      appliedActions,
    };
  }
}
