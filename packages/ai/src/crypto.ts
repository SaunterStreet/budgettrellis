import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM encryption for provider credentials stored in the database.
 * The master key lives ONLY in server environment (CREDENTIAL_ENCRYPTION_KEY,
 * 32 bytes base64 or 64 hex chars). Ciphertext format:
 *   v1:<iv-b64>:<authTag-b64>:<ciphertext-b64>
 */

const FORMAT = 'v1';

function masterKey(): Buffer {
  const raw = process.env['CREDENTIAL_ENCRYPTION_KEY'] ?? '';
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, 'hex');
  const b64 = Buffer.from(raw, 'base64');
  if (b64.length === 32) return b64;
  throw new Error('CREDENTIAL_ENCRYPTION_KEY must be 64 hex chars or base64 of 32 bytes');
}

export function isEncryptionConfigured(): boolean {
  const raw = process.env['CREDENTIAL_ENCRYPTION_KEY'] ?? '';
  return /^[0-9a-f]{64}$/i.test(raw) || Buffer.from(raw, 'base64').length === 32;
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKey(), iv);
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [FORMAT, iv.toString('base64'), tag.toString('base64'), ct.toString('base64')].join(':');
}

export function decryptSecret(packed: string): string {
  const [version, ivB64, tagB64, ctB64] = packed.split(':');
  if (version !== FORMAT || !ivB64 || !tagB64 || !ctB64)
    throw new Error('invalid ciphertext format');
  const decipher = createDecipheriv('aes-256-gcm', masterKey(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]).toString(
    'utf8',
  );
}

/** Masked, safe-to-display hint: last 4 characters only. */
export function keyHint(plaintext: string): string {
  if (plaintext.length <= 4) return '••••';
  return `…${plaintext.slice(-4)}`;
}
