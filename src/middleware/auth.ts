import { Request, Response, NextFunction } from 'express';
import { verifySessionToken } from '../lib/auth-crypto.ts';
import { getActiveAccountById, PublicAccount } from '../db/accounts.ts';

export const SESSION_COOKIE_NAME = 'hader_session';

export interface AuthRequest extends Request {
  account?: PublicAccount;
}

function extractCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      const val = part.slice(idx + 1).trim();
      return val ? decodeURIComponent(val) : null;
    }
  }
  return null;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure;
}

export function setSessionCookie(req: Request, res: Response, token: string) {
  const isHttps = isHttpsRequest(req);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    path: '/',
    maxAge: 1000 * 60 * 60 * 24,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
  });
}

export function clearSessionCookie(req: Request, res: Response) {
  const isHttps = isHttpsRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    path: '/',
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
  });
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.split('Bearer ')[1]
      : null;
  const token = bearerToken || extractCookieToken(req.headers.cookie);

  if (!token) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً.' });
    return;
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'جلسة الدخول منتهية أو غير صالحة.' });
    return;
  }

  try {
    const account = await getActiveAccountById(payload.accountId);
    if (!account) {
      res.status(401).json({ error: 'الحساب غير موجود أو تم تعطيله.' });
      return;
    }
    req.account = account;
    next();
  } catch (error) {
    console.error('Error verifying account session:', error);
    res.status(500).json({ error: 'تعذر التحقق من الجلسة.' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.account || req.account.role !== 'admin') {
    res
      .status(403)
      .json({ error: 'هذه العملية متاحة لحساب الإدارة فقط.' });
    return;
  }
  next();
};
