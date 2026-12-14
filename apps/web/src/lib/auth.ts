import { cookies } from 'next/headers';
import { cache } from 'react';
import { getDb } from '@budgettrellis/database';
import { newSessionToken, verifyPassword } from '@budgettrellis/shared';

/**
 * Admin session auth: DB-backed sessions with httpOnly SameSite cookies.
 * Login is rate-limited via User.failedAttempts/lockedUntil.
 */

export const SESSION_COOKIE = 'bt_admin_session';
const SESSION_TTL_MS = 7 * 24 * 3600_000;
const MAX_FAILED_ATTEMPTS = 8;
const LOCK_MINUTES = 15;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'EDITOR' | 'VIEWER';
}

export async function login(
  email: string,
  password: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getDb();
  const normalized = email.trim().toLowerCase();
  const user = await db.user.findUnique({ where: { email: normalized } });
  if (!user) {
    return { ok: false, error: 'Invalid email or password.' };
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return { ok: false, error: 'Too many attempts — try again in a few minutes.' };
  }
  if (!verifyPassword(password, user.passwordHash)) {
    const failed = await db.user.update({
      where: { id: user.id },
      data: { failedAttempts: { increment: 1 } },
    });
    if (failed.failedAttempts >= MAX_FAILED_ATTEMPTS)
      await db.user.update({
        where: { id: user.id },
        data: { lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
      });
    return { ok: false, error: 'Invalid email or password.' };
  }
  await db.user.update({
    where: { id: user.id },
    data: { failedAttempts: 0, lockedUntil: null },
  });

  const token = newSessionToken();
  await db.session.create({
    data: { token, userId: user.id, expiresAt: new Date(Date.now() + SESSION_TTL_MS) },
  });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env['NODE_ENV'] === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  });
  await db.auditLog.create({ data: { userId: user.id, action: 'auth.login' } });
  return { ok: true };
}

export async function logout(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await getDb().session.deleteMany({ where: { token } });
  }
  store.delete(SESSION_COOKIE);
}

/** Current admin user or null. Cached per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = getDb();
  const session = await db.session.findUnique({
    where: { token },
    include: { user: true },
  });
  if (!session || session.expiresAt <= new Date()) return null;
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    role: session.user.role,
  };
});

export async function requireAdmin(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user || user.role !== 'ADMIN') throw new Error('UNAUTHORIZED');
  return user;
}
