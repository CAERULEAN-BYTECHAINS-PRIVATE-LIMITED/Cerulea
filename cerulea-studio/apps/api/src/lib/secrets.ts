import crypto from 'node:crypto';

/**
 * Shared server-side AES-256-GCM secret encryption helpers.
 * Used by Step 4 Economics (`project_secrets`) and Step 5 Integrations (`project_secrets`).
 */

function encryptionKey(): Buffer {
  const raw = process.env.CERULEA_SECRETS_KEY?.trim() || 'cerulea-dev-local-secrets-key-do-not-use-in-prod';
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export interface EncryptedSecret {
  ciphertextB64: string;
  ivB64: string;
  authTagB64: string;
  last4: string;
}

export function encryptSecret(plaintext: string): EncryptedSecret {
  const key = encryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const trimmed = plaintext.trim();
  return {
    ciphertextB64: ciphertext.toString('base64'),
    ivB64: iv.toString('base64'),
    authTagB64: authTag.toString('base64'),
    last4: trimmed.length >= 4 ? trimmed.slice(-4) : '****',
  };
}

export function decryptSecret(enc: Pick<EncryptedSecret, 'ciphertextB64' | 'ivB64' | 'authTagB64'>): string {
  const key = encryptionKey();
  const iv = Buffer.from(enc.ivB64, 'base64');
  const authTag = Buffer.from(enc.authTagB64, 'base64');
  const ciphertext = Buffer.from(enc.ciphertextB64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
