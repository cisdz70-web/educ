import * as scryptJsModule from 'scrypt-js';
import type { WorkerDbEnv } from '../db/index.ts';

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_PREFIX = 'pbkdf2_sha256';
const LEGACY_SCRYPT_N = 16384;
const LEGACY_SCRYPT_R = 8;
const LEGACY_SCRYPT_P = 1;
const LEGACY_SCRYPT_KEYLEN = 64;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function randomBytesWeb(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  try {
    const binary = atob(padded + '='.repeat(padLength));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function importHmacKey(
  secretBytes: Uint8Array,
  usages: KeyUsage[]
): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(secretBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages
  );
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

async function resolveEnvValue(
  env: WorkerDbEnv | undefined,
  key: keyof WorkerDbEnv
): Promise<string> {
  const fromBinding = env?.[key];
  if (typeof fromBinding === 'string') {
    const cleaned = stripOuterQuotes(fromBinding);
    if (cleaned) return cleaned;
  } else if (
    fromBinding &&
    typeof fromBinding === 'object' &&
    'get' in fromBinding &&
    typeof fromBinding.get === 'function'
  ) {
    try {
      const secret = await fromBinding.get();
      if (typeof secret === 'string') {
        const cleaned = stripOuterQuotes(secret);
        if (cleaned) return cleaned;
      }
    } catch {
      // Fall through to process.env
    }
  }
  if (typeof process !== 'undefined' && process.env) {
    const fromProcess = process.env[key];
    if (typeof fromProcess === 'string') {
      const cleaned = stripOuterQuotes(fromProcess);
      if (cleaned) return cleaned;
    }
  }
  return '';
}

async function deriveSessionKey(env?: WorkerDbEnv): Promise<CryptoKey> {
  const configured = await resolveEnvValue(env, 'SESSION_SECRET');
  if (configured && configured.length >= 16) {
    return importHmacKey(textEncoder.encode(configured), ['sign', 'verify']);
  }

  const secretMaterial =
    (await resolveEnvValue(env, 'NEON_PASSWORD')) ||
    (await resolveEnvValue(env, 'DATABASE_URL')) ||
    env?.HYPERDRIVE?.connectionString?.trim() ||
    (await resolveEnvValue(env, 'ADMIN_PASSCODE')) ||
    (await resolveEnvValue(env, 'SQL_PASSWORD'));

  if (secretMaterial) {
    const materialKey = await importHmacKey(
      textEncoder.encode(secretMaterial),
      ['sign']
    );
    const derivedRaw = await globalThis.crypto.subtle.sign(
      'HMAC',
      materialKey,
      toArrayBuffer(textEncoder.encode('hader-session-secret-v1'))
    );
    return importHmacKey(new Uint8Array(derivedRaw), ['sign', 'verify']);
  }

  throw new Error(
    'SESSION_SECRET غير مضبوط في متغيرات البيئة (Cloudflare Worker Secrets).'
  );
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(textEncoder.encode(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      iterations,
    },
    baseKey,
    256
  );
  return new Uint8Array(derived);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytesWeb(16);
  const derived = await derivePbkdf2Bits(password, salt, PBKDF2_ITERATIONS);
  return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  // Web Crypto PBKDF2 format: pbkdf2_sha256$<iterations>$<saltHex>$<hashHex>
  if (storedHash.startsWith(`${PBKDF2_PREFIX}$`)) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const salt = hexToBytes(parts[2]);
    const expected = hexToBytes(parts[3]);
    if (
      !Number.isInteger(iterations) ||
      iterations <= 0 ||
      iterations > PBKDF2_ITERATIONS ||
      !salt ||
      !expected
    ) {
      return false;
    }
    try {
      const actual = await derivePbkdf2Bits(password, salt, iterations);
      return constantTimeEqual(actual, expected);
    } catch {
      return false;
    }
  }

  // Legacy scrypt format (<saltHex>:<derivedHex>) verified via Workers-compatible scrypt-js
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const expected = hexToBytes(keyHex);
    if (!expected || expected.length !== LEGACY_SCRYPT_KEYLEN) return false;
    const scryptFn =
      typeof scryptJsModule.scrypt === 'function'
        ? scryptJsModule.scrypt
        : (
            scryptJsModule as unknown as {
              default?: { scrypt?: typeof scryptJsModule.scrypt };
            }
          ).default?.scrypt;
    if (!scryptFn) return false;
    const derived = await scryptFn(
      textEncoder.encode(password),
      textEncoder.encode(salt),
      LEGACY_SCRYPT_N,
      LEGACY_SCRYPT_R,
      LEGACY_SCRYPT_P,
      LEGACY_SCRYPT_KEYLEN
    );
    return constantTimeEqual(expected, derived);
  } catch {
    return false;
  }
}

export async function safeEqualString(a: string, b: string): Promise<boolean> {
  const [digestA, digestB] = await Promise.all([
    globalThis.crypto.subtle.digest(
      'SHA-256',
      toArrayBuffer(textEncoder.encode(a))
    ),
    globalThis.crypto.subtle.digest(
      'SHA-256',
      toArrayBuffer(textEncoder.encode(b))
    ),
  ]);
  return constantTimeEqual(new Uint8Array(digestA), new Uint8Array(digestB));
}

export interface SessionTokenPayload {
  accountId: number;
  username: string;
  role: string;
  exp: number;
}

export async function signSessionToken(
  payload: {
    accountId: number;
    username: string;
    role: string;
  },
  env?: WorkerDbEnv
): Promise<string> {
  const fullPayload: SessionTokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24, // 24 hours
  };
  const encoded = bytesToBase64Url(
    textEncoder.encode(JSON.stringify(fullPayload))
  );
  const key = await deriveSessionKey(env);
  const sigRaw = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    toArrayBuffer(textEncoder.encode(encoded))
  );
  const sig = bytesToBase64Url(new Uint8Array(sigRaw));
  return `${encoded}.${sig}`;
}

export async function verifySessionToken(
  token: string,
  env?: WorkerDbEnv
): Promise<SessionTokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const sigBytes = base64UrlToBytes(sig);
  if (!sigBytes) return null;

  try {
    const key = await deriveSessionKey(env);
    const validSig = await globalThis.crypto.subtle.verify(
      'HMAC',
      key,
      toArrayBuffer(sigBytes),
      toArrayBuffer(textEncoder.encode(encoded))
    );
    if (!validSig) return null;

    const payloadBytes = base64UrlToBytes(encoded);
    if (!payloadBytes) return null;
    const parsed = JSON.parse(
      textDecoder.decode(payloadBytes)
    ) as SessionTokenPayload;
    if (!parsed || typeof parsed.accountId !== 'number') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}
