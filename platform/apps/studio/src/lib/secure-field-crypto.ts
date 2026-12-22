/** Browser-only cryptography for Blueprint field encryption. Secret keys never enter API requests. */
const encoder = new TextEncoder();

export function bytesToHex(bytes: Uint8Array): string {
  return `0x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export function hexToBytes(value: string, size?: number): Uint8Array<ArrayBuffer> {
  if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(value) || (size !== undefined && value.length !== size * 2 + 2)) {
    throw new Error(size ? `Expected exactly ${size} bytes of hexadecimal key material.` : 'Expected hexadecimal bytes.');
  }
  const bytes = new Uint8Array((value.length - 2) / 2);
  for (let offset = 0; offset < bytes.length; offset++) {
    bytes[offset] = Number.parseInt(value.slice(2 + offset * 2, 4 + offset * 2), 16);
  }
  return bytes;
}

export function generateFieldKey(): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function keyCommitment(rawKeyHex: string): Promise<string> {
  const raw = hexToBytes(rawKeyHex, 32);
  const domain = encoder.encode('cerulea.secure_field.key.v1');
  const preimage = new Uint8Array(domain.length + raw.length);
  preimage.set(domain);
  preimage.set(raw, domain.length);
  return bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', preimage)));
}

export type FieldContext = {
  deployment: string;
  collection: string;
  field: string;
  primary: string;
  epoch: number;
};

function authenticatedContext(context: FieldContext): Uint8Array<ArrayBuffer> {
  return new Uint8Array(encoder.encode(JSON.stringify([
    'cerulea.secure_field.value.v1', context.deployment.toLowerCase(), context.collection,
    context.field, context.primary, context.epoch,
  ])));
}

/** Format: version byte 1, 12-byte random nonce, AES-256-GCM ciphertext plus 16-byte tag. */
export async function sealFieldValue(value: unknown, rawKeyHex: string, context: FieldContext): Promise<string> {
  const raw = hexToBytes(rawKeyHex, 32);
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode(JSON.stringify(value));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: authenticatedContext(context), tagLength: 128 },
    key, plaintext,
  ));
  const sealed = new Uint8Array(1 + nonce.length + encrypted.length);
  sealed[0] = 1;
  sealed.set(nonce, 1);
  sealed.set(encrypted, 13);
  raw.fill(0);
  return bytesToHex(sealed);
}

export async function openFieldValue(sealedHex: string, rawKeyHex: string, context: FieldContext): Promise<unknown> {
  const sealed = hexToBytes(sealedHex);
  if (sealed.length < 29 || sealed[0] !== 1) throw new Error('Unknown or incomplete secure-field envelope.');
  const raw = hexToBytes(rawKeyHex, 32);
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: sealed.subarray(1, 13), additionalData: authenticatedContext(context), tagLength: 128 },
    key, sealed.subarray(13),
  );
  raw.fill(0);
  return JSON.parse(new TextDecoder().decode(plain));
}

/** Wrap a field key for a role with AES-256-KW. The role key stays in the browser. */
export async function wrapFieldKey(rawFieldKeyHex: string, rawRoleKeyHex: string): Promise<string> {
  const fieldRaw = hexToBytes(rawFieldKeyHex, 32);
  const roleRaw = hexToBytes(rawRoleKeyHex, 32);
  const fieldKey = await crypto.subtle.importKey('raw', fieldRaw, 'AES-GCM', true, ['encrypt', 'decrypt']);
  const roleKey = await crypto.subtle.importKey('raw', roleRaw, 'AES-KW', false, ['wrapKey']);
  const wrapped = await crypto.subtle.wrapKey('raw', fieldKey, roleKey, 'AES-KW');
  fieldRaw.fill(0);
  roleRaw.fill(0);
  return bytesToHex(new Uint8Array(wrapped));
}

export async function unwrapFieldKey(wrappedHex: string, rawRoleKeyHex: string): Promise<string> {
  const roleRaw = hexToBytes(rawRoleKeyHex, 32);
  const roleKey = await crypto.subtle.importKey('raw', roleRaw, 'AES-KW', false, ['unwrapKey']);
  const fieldKey = await crypto.subtle.unwrapKey('raw', hexToBytes(wrappedHex), roleKey, 'AES-KW',
    'AES-GCM', true, ['encrypt', 'decrypt']);
  roleRaw.fill(0);
  return bytesToHex(new Uint8Array(await crypto.subtle.exportKey('raw', fieldKey)));
}
