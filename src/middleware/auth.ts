import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { verifySessionToken } from '../lib/auth-crypto.ts';
import { getActiveAccountById, type PublicAccount } from '../db/accounts.ts';
import type { WorkerDbEnv } from '../db/index.ts';

export const SESSION_COOKIE_NAME = 'hader_session';

export interface WorkerBindings extends WorkerDbEnv {
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

export type AppVariables = {
  account: PublicAccount;
};

export type AppEnv = {
  Bindings: WorkerBindings;
  Variables: AppVariables;
};

function isHttpsRequest(c: Context<AppEnv>): boolean {
  const forwardedProto = c.req.header('x-forwarded-proto');
  if (
    typeof forwardedProto === 'string' &&
    forwardedProto.split(',')[0].trim() === 'https'
  ) {
    return true;
  }
  try {
    return new URL(c.req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function setSessionCookie(c: Context<AppEnv>, token: string) {
  const isHttps = isHttpsRequest(c);
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    path: '/',
    maxAge: 60 * 60 * 24, // 24 hours in seconds
    sameSite: isHttps ? 'None' : 'Lax',
    secure: isHttps,
  });
}

export function clearSessionCookie(c: Context<AppEnv>) {
  const isHttps = isHttpsRequest(c);
  deleteCookie(c, SESSION_COOKIE_NAME, {
    path: '/',
    sameSite: isHttps ? 'None' : 'Lax',
    secure: isHttps,
  });
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const authHeader = c.req.header('authorization');
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : null;
  const cookieToken = getCookie(c, SESSION_COOKIE_NAME) || null;
  const token = bearerToken || cookieToken;

  if (!token) {
    return c.json({ error: 'يرجى تسجيل الدخول أولاً.' }, 401);
  }

  const payload = await verifySessionToken(token, c.env);
  if (!payload) {
    return c.json({ error: 'جلسة الدخول منتهية أو غير صالحة.' }, 401);
  }

  try {
    const account = await getActiveAccountById(payload.accountId);
    if (!account) {
      return c.json({ error: 'الحساب غير موجود أو تم تعطيله.' }, 401);
    }
    c.set('account', account);
    await next();
  } catch (error) {
    console.error('Error verifying account session:', error);
    return c.json({ error: 'تعذر التحقق من الجلسة.' }, 500);
  }
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const account = c.get('account');
  if (!account || account.role !== 'admin') {
    return c.json({ error: 'هذه العملية متاحة لحساب الإدارة فقط.' }, 403);
  }
  await next();
};

export const requireSupervisorOrAdmin: MiddlewareHandler<AppEnv> = async (
  c,
  next
) => {
  const account = c.get('account');
  if (
    !account ||
    (account.role !== 'admin' && account.role !== 'supervisor')
  ) {
    return c.json(
      { error: 'هذه العملية متاحة لحساب الإدارة أو مشرفي التربية فقط.' },
      403
    );
  }
  await next();
};
