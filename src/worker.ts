import { env as runtimeEnv } from 'cloudflare:workers';
import type { ExecutionContext } from 'hono';
import { createApiApp, type WorkerBindings } from './api/app.ts';

const apiApp = createApiApp();

const WORKER_ENV_KEYS: ReadonlyArray<keyof WorkerBindings> = [
  'ASSETS',
  'HYPERDRIVE',
  'DATABASE_URL',
  'NEON_HOST',
  'NEON_DB_NAME',
  'NEON_USER',
  'NEON_PASSWORD',
  'SQL_HOST',
  'SQL_USER',
  'SQL_PASSWORD',
  'SQL_DB_NAME',
  'ADMIN_PASSCODE',
  'SESSION_SECRET',
  'ALLOWED_ORIGINS',
];

function mergeWorkerEnv(env: WorkerBindings | undefined): WorkerBindings {
  const merged: Record<string, unknown> = { ...(env || {}) };
  const cfEnv = runtimeEnv as Record<string, unknown> | undefined;
  if (cfEnv) {
    for (const key of WORKER_ENV_KEYS) {
      if (merged[key] === undefined && cfEnv[key] !== undefined) {
        merged[key] = cfEnv[key];
      }
    }
  }
  return merged as WorkerBindings;
}

export default {
  async fetch(
    request: Request,
    env: WorkerBindings,
    ctx: ExecutionContext
  ): Promise<Response> {
    const mergedEnv = mergeWorkerEnv(env);
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return apiApp.fetch(request, mergedEnv, ctx);
    }

    if (mergedEnv.ASSETS) {
      return mergedEnv.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
