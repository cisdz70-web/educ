import crypto from 'node:crypto';
import type { WorkerDbEnv } from '../db/index.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(env?: WorkerDbEnv): string {
  const configured = (
    env?.SESSION_SECRET ??
    process.env.SESSION_SECRET ??
    ''
  ).trim();
  if (configured && configured.length >= 16) {
    return configured;
  }

  const secretMaterial =
    (env?.NEON_PASSWORD ?? process.env.NEON_PASSWORD)?.trim() ||
    (env?.DATABASE_URL ?? process.env.DATABASE_URL)?.trim() ||
    env?.HYPERDRIVE?.connectionString?.trim() ||
    (env?.SQL_PASSWORD ?? process.env.SQL_PASSWORD)?.trim();

  if (secretMaterial) {
    return crypto
      .createHmac('sha256', secretMaterial)
      .update('hader-session-secret-v1')
      .digest('hex');
  }

  return EPHEMERAL_FALLBACK_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function safeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export interface SessionTokenPayload {
  accountId: number;
  username: string;
  role: string;
  exp: number;
}

export function signSessionToken(
  payload: {
    accountId: number;
    username: string;
    role: string;
  },
  env?: WorkerDbEnv
): string {
  const fullPayload: SessionTokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24, // 24 hours
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', getSessionSecret(env))
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string,
  env?: WorkerDbEnv
): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret(env))
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionTokenPayload;
    if (!parsed || typeof parsed.accountId !== 'number') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}
