import crypto from 'node:crypto';
import type { ApisStore } from '../db/store.js';
import type { KeyCustodyDriver } from '../drivers/integrations.js';

export interface RelayerSubmissionInput {
  deploymentId: string;
  authoriser: string;
  action: string;
  callHash: string;
  nonce: string;
  expiresAt: string;
  authoriserPublicKeyHex?: string;
  authoriserSignatureHex?: string;
}

export interface RelayerReceipt {
  txHash: string;
  deploymentId: string;
  authoriser: string;
  action: string;
  callHash: string;
  sponsorKeyHex: string;
  sponsorSignatureHex: string;
  dispatchedToChain?: boolean;
  chainTxHash?: string;
  submittedAt: string;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;

/**
 * Relayer service enforcing sponsor key custody, 10-minute authorisation window,
 * nonce replay protection, authoriser signature check, and per-tenant/account/action quotas (API-046..049).
 */
export class RelayerService {
  private usedNonces = new Set<string>();
  private tenantCounts = new Map<string, number>();
  private accountCounts = new Map<string, number>();
  private actionCounts = new Map<string, number>();
  private throttled = new Set<string>();

  constructor(
    private readonly custody: KeyCustodyDriver,
    private readonly store?: ApisStore
  ) {}

  async hydrate(): Promise<void> {
    // Normalized SQL tables (relayer_nonces, relayer_quotas) are queried directly via ApisStore.
  }

  throttleAccount(deploymentId: string, accountId: string) {
    const key = `${deploymentId}:${accountId}`;
    this.throttled.add(key);
    if (this.store) {
      void this.store.setRelayerThrottled(key, true);
    }
  }

  releaseAccount(deploymentId: string, accountId: string) {
    const key = `${deploymentId}:${accountId}`;
    this.throttled.delete(key);
    if (this.store) {
      void this.store.setRelayerThrottled(key, false);
    }
  }

  async isThrottledAsync(deploymentId: string, accountId: string): Promise<boolean> {
    const key = `${deploymentId}:${accountId}`;
    if (this.store) {
      const throttled = await this.store.isRelayerThrottled(key);
      if (throttled) this.throttled.add(key);
      else this.throttled.delete(key);
      return throttled;
    }
    return this.throttled.has(key);
  }

  async submitOnBehalf(
    input: RelayerSubmissionInput,
    quotas: { tenantQuota?: number; accountQuota?: number; actionQuota?: number } | number = 10_000,
    dispatch?: (payload: {
      deploymentId: string;
      authoriser: string;
      action: string;
      callHash: string;
      nonce: string;
      signatureHex: string;
      sponsorKeyHex: string;
    }) => Promise<{ txHash?: string; accepted?: boolean } | null | undefined>
  ): Promise<RelayerReceipt> {
    const resolvedQuotas =
      typeof quotas === 'number'
        ? { tenantQuota: quotas, accountQuota: 1_000, actionQuota: 5_000 }
        : {
            tenantQuota: quotas.tenantQuota ?? 10_000,
            accountQuota: quotas.accountQuota ?? 1_000,
            actionQuota: quotas.actionQuota ?? 5_000,
          };

    const accountKey = `${input.deploymentId}:${input.authoriser}`;
    const isThrottled = this.store
      ? await this.store.isRelayerThrottled(accountKey)
      : this.throttled.has(accountKey);
    if (isThrottled) {
      throw new Error('Account is throttled for this deployment.');
    }

    if (input.authoriserPublicKeyHex && input.authoriserSignatureHex) {
      const msg = Buffer.from(`${input.deploymentId}:${input.action}:${input.callHash}:${input.nonce}:${input.expiresAt}`);
      const pubDer = Buffer.concat([
        Buffer.from('302a300506032b6570032100', 'hex'),
        Buffer.from(input.authoriserPublicKeyHex, 'hex'),
      ]);
      const pubKey = crypto.createPublicKey({ key: pubDer, format: 'der', type: 'spki' });
      const ok = crypto.verify(null, msg, pubKey, Buffer.from(input.authoriserSignatureHex, 'hex'));
      if (!ok) {
        throw new Error('Authoriser signature verification failed.');
      }
    }

    const nonceKey = `${input.deploymentId}:${input.authoriser}:${input.nonce}`;
    if (!this.store && this.usedNonces.has(nonceKey)) {
      throw new Error('Authorisation nonce has already been used.');
    }
    const expMs = new Date(input.expiresAt).getTime();
    const now = Date.now();
    if (!Number.isFinite(expMs) || expMs < now || expMs - now > TEN_MINUTES_MS + 5000) {
      throw new Error('Authorisation window is expired or exceeds the ten-minute limit.');
    }

    const actionKey = `${input.deploymentId}:${input.action}`;
    const tenantUsed = this.store
      ? await this.store.getRelayerCount(`tenant:${input.deploymentId}`)
      : (this.tenantCounts.get(input.deploymentId) ?? 0);
    if (tenantUsed >= resolvedQuotas.tenantQuota) {
      throw new Error('Tenant relayer quota exceeded.');
    }
    const accountUsed = this.store
      ? await this.store.getRelayerCount(`account:${accountKey}`)
      : (this.accountCounts.get(accountKey) ?? 0);
    if (accountUsed >= resolvedQuotas.accountQuota) {
      throw new Error('Account relayer quota exceeded.');
    }
    const actionUsed = this.store
      ? await this.store.getRelayerCount(`action:${actionKey}`)
      : (this.actionCounts.get(actionKey) ?? 0);
    if (actionUsed >= resolvedQuotas.actionQuota) {
      throw new Error('Action relayer quota exceeded.');
    }

    if (this.store) {
      const claimed = await this.store.claimRelayerNonce(nonceKey, input.deploymentId, input.authoriser);
      if (!claimed) {
        throw new Error('Authorisation nonce has already been used.');
      }
      await Promise.all([
        this.store.incrementRelayerCount(`tenant:${input.deploymentId}`),
        this.store.incrementRelayerCount(`account:${accountKey}`),
        this.store.incrementRelayerCount(`action:${actionKey}`),
      ]);
    } else {
      this.usedNonces.add(nonceKey);
      this.tenantCounts.set(input.deploymentId, tenantUsed + 1);
      this.accountCounts.set(accountKey, accountUsed + 1);
      this.actionCounts.set(actionKey, actionUsed + 1);
    }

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

    let dispatchedToChain = false;
    let chainTxHash: string | undefined;
    if (dispatch) {
      const chainRes = await dispatch({
        deploymentId: input.deploymentId,
        authoriser: input.authoriser,
        action: input.action,
        callHash: input.callHash,
        nonce: input.nonce,
        signatureHex: sig,
        sponsorKeyHex: publicKeyHex,
      });
      if (chainRes && (chainRes.accepted || chainRes.txHash)) {
        dispatchedToChain = true;
        chainTxHash = chainRes.txHash;
      }
    }

    const receipt: RelayerReceipt = {
      txHash,
      deploymentId: input.deploymentId,
      authoriser: input.authoriser,
      action: input.action,
      callHash: input.callHash,
      sponsorKeyHex: publicKeyHex,
      sponsorSignatureHex: sig,
      dispatchedToChain,
      ...(chainTxHash ? { chainTxHash } : {}),
      submittedAt: new Date().toISOString(),
    };

    if (this.store) {
      await this.store.setStateJson(`rel_receipt:${receipt.txHash}`, receipt);
      const existing = (await this.store.getStateJson<RelayerReceipt[]>(`rel_receipts:${input.authoriser}`)) ?? [];
      await this.store.setStateJson(`rel_receipts:${input.authoriser}`, [receipt, ...existing].slice(0, 200));
    }

    return receipt;
  }
}
