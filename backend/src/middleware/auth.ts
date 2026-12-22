import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { pool, DbRow } from '../config/db';
import { Errors } from '../utils/errors';

export type UserRole = 'ADMIN' | 'MANAGER' | 'CASHIER' | 'DELIVERY';

export interface AuthUser {
  user_id: number;
  username: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface TokenPayload {
  sub: number;
  username: string;
  role: UserRole;
}

export const AUTH_COOKIE_NAME = 'dsms_token';

export function signAuthToken(user: { user_id: number; username: string; role: UserRole }): string {
  return jwt.sign(
    { sub: user.user_id, username: user.username, role: user.role },
    env.JWT_SECRET,
    { expiresIn: '12h' },
  );
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: '/',
  });
}

/**
 * Authenticates requests using either the httpOnly cookie or Authorization: Bearer <token>.
 * Also enforces the 30-minute idle session expiry rule against users.last_activity_at.
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    let token: string | undefined;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (req.cookies && typeof req.cookies[AUTH_COOKIE_NAME] === 'string') {
      token = req.cookies[AUTH_COOKIE_NAME];
    }

    if (!token) {
      return next(Errors.unauthorized('Authentication token missing'));
    }

    let payload: TokenPayload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET) as unknown as TokenPayload;
    } catch {
      clearAuthCookie(res);
      return next(Errors.unauthorized('Invalid or expired session token'));
    }

    const [rows] = await pool.query<DbRow[]>(
      `SELECT user_id, username, full_name, role, is_active, last_activity_at,
              TIMESTAMPDIFF(SECOND, last_activity_at, NOW()) AS idle_seconds
       FROM users
       WHERE user_id = ?`,
      [payload.sub],
    );

    const userRow = rows[0];
    if (!userRow || !userRow.is_active) {
      clearAuthCookie(res);
      return next(Errors.unauthorized('Account is inactive or does not exist'));
    }

    // Idle timeout check (default 30 minutes)
    const maxIdleSeconds = env.JWT_IDLE_MINUTES * 60;
    if (
      userRow.idle_seconds !== null &&
      Number(userRow.idle_seconds) > maxIdleSeconds
    ) {
      clearAuthCookie(res);
      return next(Errors.unauthorized('Session expired due to inactivity. Please log in again.'));
    }

    // Refresh activity timestamp asynchronously/non-blocking (keep simple sequential for consistency)
    await pool.execute('UPDATE users SET last_activity_at = NOW() WHERE user_id = ?', [
      userRow.user_id,
    ]);

    req.user = {
      user_id: Number(userRow.user_id),
      username: String(userRow.username),
      full_name: String(userRow.full_name),
      role: userRow.role as UserRole,
      is_active: Boolean(userRow.is_active),
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Role-based authorization middleware (RBAC).
 */
export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(Errors.unauthorized());
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        Errors.forbidden(`Access denied. Required role: ${allowedRoles.join(' or ')}`),
      );
    }
    return next();
  };
}
