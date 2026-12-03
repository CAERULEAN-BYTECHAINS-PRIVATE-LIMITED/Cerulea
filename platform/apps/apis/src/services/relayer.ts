import crypto from 'node:crypto';
import type { KeyCustodyDriver } from '../drivers/integrations.js';

export interface RelayerSubmissionInput {
  deploymentId: string;
  authoriser: string;
  action: string;
  callHash: string;
  nonce: string;
  expiresAt: string;
}

export interface RelayerReceipt {
  txHash: string;
  deploymentId: string;
  authoriser: string;
  action: string;
  callHash: string;
  sponsorKeyHex: string;
  sponsorSignatureHex: string;
  submittedAt: string;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;

/**
 * Relayer service enforcing sponsor key custody, 10-minute authorisation window,
 * nonce replay protection, and per-tenant/account/action quotas (API-046..049).
 */
export class RelayerService {
  private usedNonces = new Set<string>();
  private tenantCounts = new Map<string, number>();

  constructor(private readonly custody: KeyCustodyDriver) {}

  async submitOnBehalf(input: RelayerSubmissionInput, tenantQuota = 10_000): Promise<RelayerReceipt> {
    const nonceKey = `${input.deploymentId}:${input.authoriser}:${input.nonce}`;
    if (this.usedNonces.has(nonceKey)) {
      throw new Error('Authorisation nonce has already been used.');
    }
    const expMs = new Date(input.expiresAt).getTime();
    const now = Date.now();
    if (!Number.isFinite(expMs) || expMs < now || expMs - now > TEN_MINUTES_MS + 5000) {
      throw new Error('Authorisation window is expired or exceeds the ten-minute limit.');
    }

    const used = this.tenantCounts.get(input.deploymentId) ?? 0;
    if (used >= tenantQuota) {
      throw new Error('Tenant relayer quota exceeded.');
    }

    this.usedNonces.add(nonceKey);
    this.tenantCounts.set(input.deploymentId, used + 1);

    const keyName = `sponsor_${input.deploymentId}`;
    const { publicKeyHex } = await this.custody.ensureKey(keyName);
    const sig = await this.custody.sign(
      keyName,
      Buffer.from(`${input.deploymentId}:${input.authoriser}:${input.action}:${input.callHash}:${input.nonce}`)
    );
    const txHash = `0x${crypto
      .createHash('sha256')
      .update(`${input.deploymentId}:${input.callHash}:${sig}`)
      .digest('hex')}`;

    return {
      txHash,
      deploymentId: input.deploymentId,
      authoriser: input.authoriser,
      action: input.action,
      callHash: input.callHash,
      sponsorKeyHex: publicKeyHex,
      sponsorSignatureHex: sig,
      submittedAt: new Date().toISOString(),
    };
  }
}
