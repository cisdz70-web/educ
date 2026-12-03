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

export interface WorkerDbEnv {
  HYPERDRIVE?: { connectionString: string };
  DATABASE_URL?: string;
  NEON_HOST?: string;
  NEON_DB_NAME?: string;
  NEON_USER?: string;
  NEON_PASSWORD?: string;
  SQL_HOST?: string;
  SQL_USER?: string;
  SQL_PASSWORD?: string;
  SQL_DB_NAME?: string;
  ADMIN_PASSCODE?: string;
  SESSION_SECRET?: string;
  ALLOWED_ORIGINS?: string;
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

function readProcessEnv(key: string): string {
  if (typeof process === 'undefined' || !process.env) return '';
  return (process.env[key] || '').trim();
}

export function isNeonConfigured(env?: WorkerDbEnv): boolean {
  const host = (env?.NEON_HOST || readProcessEnv('NEON_HOST')).trim();
  const user = (env?.NEON_USER || readProcessEnv('NEON_USER')).trim();
  const password = (env?.NEON_PASSWORD || readProcessEnv('NEON_PASSWORD')).trim();
  const database = (env?.NEON_DB_NAME || readProcessEnv('NEON_DB_NAME')).trim();
  const dbUrl = (env?.DATABASE_URL || readProcessEnv('DATABASE_URL')).trim();
  const hyperdrive = env?.HYPERDRIVE?.connectionString?.trim();

  return Boolean(
    hyperdrive || dbUrl || (host && user && password && database)
  );
}

export const createPool = () => {
  const host = readProcessEnv('NEON_HOST');
  const user = readProcessEnv('NEON_USER');
  const password = readProcessEnv('NEON_PASSWORD');
  const database = readProcessEnv('NEON_DB_NAME');
  const useNeon = Boolean(host && user && password && database);
  const desiredMode = useNeon ? 'neon' : 'cloudsql';

  if (!global._postgresPool || global._postgresMode !== desiredMode) {
    if (global._postgresPool) {
      void global._postgresPool.end().catch(() => undefined);
    }

    global._postgresPool = useNeon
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
      console.error('Unexpected error on idle SQL pool client:', err);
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
  const adminPasscode = (
    env.ADMIN_PASSCODE ?? readProcessEnv('ADMIN_PASSCODE')
  ).trim();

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
  const neonHost = (env.NEON_HOST || readProcessEnv('NEON_HOST')).trim();
  const neonUser = (env.NEON_USER || readProcessEnv('NEON_USER')).trim();
  const neonPassword = (
    env.NEON_PASSWORD || readProcessEnv('NEON_PASSWORD')
  ).trim();
  const neonDbName = (env.NEON_DB_NAME || readProcessEnv('NEON_DB_NAME')).trim();
  const databaseUrl = (
    env.DATABASE_URL || readProcessEnv('DATABASE_URL')
  ).trim();

  if ((neonHost && neonUser && neonPassword && neonDbName) || databaseUrl) {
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
