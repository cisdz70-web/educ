import { AsyncLocalStorage } from 'node:async_hooks';
import {
  drizzle as drizzlePg,
  type NodePgDatabase,
} from 'drizzle-orm/node-postgres';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless';
import { Pool as NeonPool } from '@neondatabase/serverless';
import { Pool as PgPool } from 'pg';
import * as schema from './schema.ts';

export type AppDatabase = NodePgDatabase<typeof schema>;

export type SecretOrString = string | { get(): Promise<string> };

export interface WorkerDbEnvPresence {
  inFetchEnv: boolean;
  inRuntimeEnv: boolean;
  fetchBindingKeys?: string[];
  runtimeBindingKeys?: string[];
}

export interface WorkerDbEnv {
  HYPERDRIVE?: { connectionString: string };
  DATABASE_URL?: SecretOrString;
  NEON_HOST?: SecretOrString;
  NEON_DB_NAME?: SecretOrString;
  NEON_USER?: SecretOrString;
  NEON_PASSWORD?: SecretOrString;
  SQL_HOST?: SecretOrString;
  SQL_USER?: SecretOrString;
  SQL_PASSWORD?: SecretOrString;
  SQL_DB_NAME?: SecretOrString;
  ADMIN_PASSCODE?: SecretOrString;
  SESSION_SECRET?: SecretOrString;
  ALLOWED_ORIGINS?: SecretOrString;
  __dbEnvPresence?: WorkerDbEnvPresence;
}

interface RequestDbContext {
  db: AppDatabase;
  queryRaw: (sql: string) => Promise<{ rows: Record<string, unknown>[] }>;
  isNeonTarget: boolean;
  adminPasscode: string;
}

const requestDbStorage = new AsyncLocalStorage<RequestDbContext>();

declare global {
  var _postgresPool: PgPool | undefined;
  var _postgresMode: 'neon' | 'cloudsql' | undefined;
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

function readProcessEnv(key: string): string {
  if (typeof process === 'undefined' || !process.env) return '';
  const raw = process.env[key];
  return typeof raw === 'string' ? stripOuterQuotes(raw) : '';
}

type StringBindingKey = Exclude<
  keyof WorkerDbEnv,
  'HYPERDRIVE' | '__dbEnvPresence'
>;

function readSyncBinding(
  env: WorkerDbEnv | undefined,
  key: StringBindingKey
): string {
  const val = env?.[key];
  if (typeof val === 'string') {
    const cleaned = stripOuterQuotes(val);
    if (cleaned) return cleaned;
  }
  return readProcessEnv(key);
}

async function resolveEnvValue(
  env: WorkerDbEnv | undefined,
  key: StringBindingKey
): Promise<string> {
  const val = env?.[key];
  if (typeof val === 'string') {
    const cleaned = stripOuterQuotes(val);
    if (cleaned) return cleaned;
  } else if (
    val &&
    typeof val === 'object' &&
    'get' in val &&
    typeof val.get === 'function'
  ) {
    try {
      const secret = await val.get();
      if (typeof secret === 'string') {
        const cleaned = stripOuterQuotes(secret);
        if (cleaned) return cleaned;
      }
    } catch (err: any) {
      console.error(
        `Failed to resolve secret binding "${String(key)}":`,
        redactConnectionStrings(err?.message || 'Unknown secret binding error')
      );
    }
  }
  return readProcessEnv(key);
}

export function redactConnectionStrings(message: string): string {
  return message.replace(
    /postgres(?:ql)?:\/\/[^\s'"`]+/gi,
    'postgresql://[REDACTED]'
  );
}

export async function getDbEnvDiagnostics(env?: WorkerDbEnv): Promise<{
  hasDatabaseUrl: boolean;
  hasDatabaseUrlInFetchEnv: boolean;
  hasDatabaseUrlInRuntimeEnv: boolean;
  hasDatabaseUrlInMergedEnv: boolean;
  hasDatabaseUrlInProcessEnv: boolean;
  hasHyperdrive: boolean;
  hasNeonVars: boolean;
  hasSessionSecret: boolean;
  fetchBindingKeys: string[];
  runtimeBindingKeys: string[];
}> {
  const [databaseUrl, neonHost, neonUser, neonPassword, neonDbName, sessionSecret] =
    await Promise.all([
      resolveEnvValue(env, 'DATABASE_URL'),
      resolveEnvValue(env, 'NEON_HOST'),
      resolveEnvValue(env, 'NEON_USER'),
      resolveEnvValue(env, 'NEON_PASSWORD'),
      resolveEnvValue(env, 'NEON_DB_NAME'),
      resolveEnvValue(env, 'SESSION_SECRET'),
    ]);

  const rawMerged = env?.DATABASE_URL;
  const hasDatabaseUrlInMergedEnv = Boolean(
    (typeof rawMerged === 'string' && stripOuterQuotes(rawMerged).length > 0) ||
      (rawMerged &&
        typeof rawMerged === 'object' &&
        'get' in rawMerged &&
        typeof rawMerged.get === 'function')
  );

  return {
    hasDatabaseUrl: Boolean(databaseUrl),
    hasDatabaseUrlInFetchEnv: Boolean(env?.__dbEnvPresence?.inFetchEnv),
    hasDatabaseUrlInRuntimeEnv: Boolean(env?.__dbEnvPresence?.inRuntimeEnv),
    hasDatabaseUrlInMergedEnv,
    hasDatabaseUrlInProcessEnv: Boolean(readProcessEnv('DATABASE_URL')),
    hasHyperdrive: Boolean(env?.HYPERDRIVE?.connectionString?.trim()),
    hasNeonVars: Boolean(neonHost && neonUser && neonPassword && neonDbName),
    hasSessionSecret: Boolean(sessionSecret),
    fetchBindingKeys: env?.__dbEnvPresence?.fetchBindingKeys ?? [],
    runtimeBindingKeys: env?.__dbEnvPresence?.runtimeBindingKeys ?? [],
  };
}

export function isNeonConfigured(env?: WorkerDbEnv): boolean {
  const host = readSyncBinding(env, 'NEON_HOST');
  const user = readSyncBinding(env, 'NEON_USER');
  const password = readSyncBinding(env, 'NEON_PASSWORD');
  const database = readSyncBinding(env, 'NEON_DB_NAME');
  const dbUrl = readSyncBinding(env, 'DATABASE_URL');
  const hyperdrive = env?.HYPERDRIVE?.connectionString?.trim();

  return Boolean(
    hyperdrive || dbUrl || (host && user && password && database)
  );
}

export const createPool = () => {
  const databaseUrl = readProcessEnv('DATABASE_URL');
  const host = readProcessEnv('NEON_HOST');
  const user = readProcessEnv('NEON_USER');
  const password = readProcessEnv('NEON_PASSWORD');
  const database = readProcessEnv('NEON_DB_NAME');
  const useNeon = Boolean(databaseUrl || (host && user && password && database));
  const desiredMode = useNeon ? 'neon' : 'cloudsql';

  if (!global._postgresPool || global._postgresMode !== desiredMode) {
    if (global._postgresPool) {
      void global._postgresPool.end().catch(() => undefined);
    }

    global._postgresPool = databaseUrl
      ? new PgPool({
          connectionString: databaseUrl,
          ssl: { rejectUnauthorized: true },
          max: 10,
          connectionTimeoutMillis: 15000,
        })
      : useNeon
        ? new PgPool({
            host,
            user,
            password,
            database,
            port: 5432,
            ssl: { rejectUnauthorized: true },
            max: 10,
            connectionTimeoutMillis: 15000,
          })
        : new PgPool({
            host: readProcessEnv('SQL_HOST'),
            user: readProcessEnv('SQL_USER'),
            password: readProcessEnv('SQL_PASSWORD'),
            database: readProcessEnv('SQL_DB_NAME'),
            max: 10,
            connectionTimeoutMillis: 15000,
          });

    global._postgresMode = desiredMode;

    global._postgresPool.on('error', (err) => {
      console.error(
        'Unexpected error on idle SQL pool client:',
        redactConnectionStrings(err?.message || 'Unknown SQL pool error')
      );
    });
  }
  return global._postgresPool;
};

let cachedNodeDb: AppDatabase | null = null;

export function getDb(): AppDatabase {
  const store = requestDbStorage.getStore();
  if (store) {
    return store.db;
  }
  if (!cachedNodeDb) {
    cachedNodeDb = drizzlePg(createPool(), { schema });
  }
  return cachedNodeDb;
}

export function getRequestAdminPasscode(): string {
  const store = requestDbStorage.getStore();
  if (store) {
    return store.adminPasscode;
  }
  return readProcessEnv('ADMIN_PASSCODE');
}

export function getRequestDbHelpers(): {
  queryRaw: (sql: string) => Promise<{ rows: Record<string, unknown>[] }>;
  isNeonTarget: boolean;
} {
  const store = requestDbStorage.getStore();
  if (store) {
    return {
      queryRaw: store.queryRaw,
      isNeonTarget: store.isNeonTarget,
    };
  }
  const nodePool = createPool();
  return {
    queryRaw: async (sql: string) => {
      const result = await nodePool.query(sql);
      return { rows: result.rows as Record<string, unknown>[] };
    },
    isNeonTarget: isNeonConfigured(),
  };
}

export async function runWithWorkerDb<T>(
  env: WorkerDbEnv,
  fn: () => Promise<T>
): Promise<T> {
  const adminPasscode = await resolveEnvValue(env, 'ADMIN_PASSCODE');

  // 1. Cloudflare Hyperdrive binding (recommended for Cloudflare Workers + Neon)
  const hyperdriveUrl = env.HYPERDRIVE?.connectionString?.trim();
  if (hyperdriveUrl) {
    const requestPool = new PgPool({
      connectionString: hyperdriveUrl,
      max: 5,
    });
    const db = drizzlePg(requestPool, { schema });
    try {
      return await requestDbStorage.run(
        {
          db,
          queryRaw: async (sql: string) => {
            const res = await requestPool.query(sql);
            return { rows: res.rows as Record<string, unknown>[] };
          },
          isNeonTarget: true,
          adminPasscode,
        },
        fn
      );
    } finally {
      await requestPool.end().catch(() => undefined);
    }
  }

  // 2. Direct Neon Serverless driver over WebSocket/HTTPS (Cloudflare Workers without Hyperdrive)
  const [neonHost, neonUser, neonPassword, neonDbName, databaseUrl] =
    await Promise.all([
      resolveEnvValue(env, 'NEON_HOST'),
      resolveEnvValue(env, 'NEON_USER'),
      resolveEnvValue(env, 'NEON_PASSWORD'),
      resolveEnvValue(env, 'NEON_DB_NAME'),
      resolveEnvValue(env, 'DATABASE_URL'),
    ]);

  if (databaseUrl || (neonHost && neonUser && neonPassword && neonDbName)) {
    const requestPool = databaseUrl
      ? new NeonPool({ connectionString: databaseUrl })
      : new NeonPool({
          host: neonHost,
          user: neonUser,
          password: neonPassword,
          database: neonDbName,
          port: 5432,
          ssl: true,
        });

    const db = drizzleNeon(requestPool, { schema }) as unknown as AppDatabase;
    try {
      return await requestDbStorage.run(
        {
          db,
          queryRaw: async (sql: string) => {
            const res = await requestPool.query(sql);
            return { rows: res.rows as Record<string, unknown>[] };
          },
          isNeonTarget: true,
          adminPasscode,
        },
        fn
      );
    } finally {
      await requestPool.end().catch(() => undefined);
    }
  }

  // 3. Local Node.js preview fallback when SQL_* env vars are explicitly present
  if (
    readProcessEnv('SQL_HOST') &&
    readProcessEnv('SQL_USER') &&
    readProcessEnv('SQL_DB_NAME')
  ) {
    const nodePool = createPool();
    const nodeDb = getDb();
    return requestDbStorage.run(
      {
        db: nodeDb,
        queryRaw: async (sql: string) => {
          const res = await nodePool.query(sql);
          return { rows: res.rows as Record<string, unknown>[] };
        },
        isNeonTarget: false,
        adminPasscode,
      },
      fn
    );
  }

  throw new Error(
    'قاعدة بيانات Neon غير مهيأة في إعدادات Worker (يرجى ضبط HYPERDRIVE أو DATABASE_URL أو NEON_*).'
  );
}
