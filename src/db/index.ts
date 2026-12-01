import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _postgresMode: 'neon' | 'cloudsql' | undefined;
}

export function isNeonConfigured(): boolean {
  return Boolean(
    process.env.NEON_HOST?.trim() &&
      process.env.NEON_USER?.trim() &&
      process.env.NEON_PASSWORD?.trim() &&
      process.env.NEON_DB_NAME?.trim()
  );
}

export const createPool = () => {
  const useNeon = isNeonConfigured();
  const desiredMode = useNeon ? 'neon' : 'cloudsql';

  if (!global._postgresPool || global._postgresMode !== desiredMode) {
    if (global._postgresPool) {
      void global._postgresPool.end().catch(() => undefined);
    }

    global._postgresPool = useNeon
      ? new Pool({
          host: process.env.NEON_HOST!.trim(),
          user: process.env.NEON_USER!.trim(),
          password: process.env.NEON_PASSWORD!.trim(),
          database: process.env.NEON_DB_NAME!.trim(),
          port: 5432,
          ssl: { rejectUnauthorized: true },
          max: 10,
          connectionTimeoutMillis: 15000,
        })
      : new Pool({
          host: process.env.SQL_HOST,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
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

export const pool = createPool();

export const db = drizzle(pool, { schema });
