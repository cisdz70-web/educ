import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const useNeon = Boolean(
  process.env.NEON_HOST?.trim() &&
    process.env.NEON_DB_NAME?.trim() &&
    process.env.NEON_USER?.trim() &&
    process.env.NEON_PASSWORD?.trim()
);

const sqlHost = useNeon ? process.env.NEON_HOST!.trim() : process.env.SQL_HOST;
const sqlDbName = useNeon
  ? process.env.NEON_DB_NAME!.trim()
  : process.env.SQL_DB_NAME;
const user = useNeon
  ? process.env.NEON_USER!.trim()
  : process.env.SQL_ADMIN_USER;
const password = useNeon
  ? process.env.NEON_PASSWORD!.trim()
  : process.env.SQL_ADMIN_PASSWORD;

if (!sqlHost) {
  throw new Error('SQL_HOST or NEON_HOST must be set in environment variables.');
}
if (!sqlDbName) {
  throw new Error(
    'SQL_DB_NAME or NEON_DB_NAME must be set in environment variables.'
  );
}
if (!user) {
  throw new Error(
    'SQL_ADMIN_USER or NEON_USER must be set in environment variables.'
  );
}
if (!password) {
  throw new Error(
    'SQL_ADMIN_PASSWORD or NEON_PASSWORD must be set in environment variables.'
  );
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    user: user,
    password: password,
    database: sqlDbName,
    ssl: useNeon,
  },
  verbose: true,
});
