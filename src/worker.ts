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

function readEnvProperty(obj: unknown, key: string): unknown {
  if (!obj || (typeof obj !== 'object' && typeof obj !== 'function')) {
    return undefined;
  }
  try {
    return (obj as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function hasNonEmptyBinding(value: unknown): boolean {
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  return Boolean(
    value &&
      typeof value === 'object' &&
      'get' in value &&
      typeof (value as { get?: unknown }).get === 'function'
  );
}

function mergeWorkerEnv(env: WorkerBindings | undefined): WorkerBindings {
  const merged: Record<string, unknown> = {};
  const cfEnv = runtimeEnv as Record<string, unknown> | undefined;

  if (env && typeof env === 'object') {
    for (const key of Object.keys(env)) {
      const val = readEnvProperty(env, key);
      if (val !== undefined) {
        merged[key] = val;
      }
    }
    for (const key of Object.getOwnPropertyNames(env)) {
      if (merged[key] === undefined) {
        const val = readEnvProperty(env, key);
        if (val !== undefined) {
          merged[key] = val;
        }
      }
    }
  }

  for (const key of WORKER_ENV_KEYS) {
    if (merged[key] === undefined) {
      const fromFetch = readEnvProperty(env, key);
      if (fromFetch !== undefined) {
        merged[key] = fromFetch;
        continue;
      }
      const fromRuntime = readEnvProperty(cfEnv, key);
      if (fromRuntime !== undefined) {
        merged[key] = fromRuntime;
      }
    }
  }

  if (cfEnv && typeof cfEnv === 'object') {
    for (const key of Object.keys(cfEnv)) {
      if (merged[key] === undefined) {
        const val = readEnvProperty(cfEnv, key);
        if (val !== undefined) {
          merged[key] = val;
        }
      }
    }
  }

  const fetchBindingKeys =
    env && typeof env === 'object'
      ? Array.from(
          new Set([
            ...Object.keys(env),
            ...Object.getOwnPropertyNames(env),
          ])
        ).filter((k) => k !== '__dbEnvPresence')
      : [];

  const runtimeBindingKeys =
    cfEnv && typeof cfEnv === 'object'
      ? Array.from(
          new Set([
            ...Object.keys(cfEnv),
            ...Object.getOwnPropertyNames(cfEnv),
          ])
        ).filter((k) => k !== '__dbEnvPresence')
      : [];

  merged.__dbEnvPresence = {
    inFetchEnv: hasNonEmptyBinding(readEnvProperty(env, 'DATABASE_URL')),
    inRuntimeEnv: hasNonEmptyBinding(readEnvProperty(cfEnv, 'DATABASE_URL')),
    fetchBindingKeys,
    runtimeBindingKeys,
  };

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
