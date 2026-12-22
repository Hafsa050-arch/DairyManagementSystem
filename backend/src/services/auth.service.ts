import bcrypt from 'bcryptjs';
import { pool, DbRow } from '../config/db';
import { Errors } from '../utils/errors';
import { signAuthToken, UserRole } from '../middleware/auth';

export interface LoginResult {
  token: string;
  user: {
    user_id: number;
    username: string;
    full_name: string;
    role: UserRole;
    is_active: boolean;
  };
}

export async function login(username: string, password: string): Promise<LoginResult> {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT user_id, username, full_name, password_hash, role, is_active
     FROM users
     WHERE username = ?`,
    [username.trim()],
  );

  const user = rows[0];
  if (!user) {
    throw Errors.unauthorized('Invalid username or password');
  }

  if (!user.is_active) {
    throw Errors.forbidden('Your account has been deactivated. Contact an administrator.');
  }

  const valid = await bcrypt.compare(password, String(user.password_hash));
  if (!valid) {
    throw Errors.unauthorized('Invalid username or password');
  }

  // Record login time as last activity so the 30-minute idle timer starts fresh
  await pool.execute('UPDATE users SET last_activity_at = NOW() WHERE user_id = ?', [
    user.user_id,
  ]);

  const token = signAuthToken({
    user_id: Number(user.user_id),
    username: String(user.username),
    role: user.role as UserRole,
  });

  return {
    token,
    user: {
      user_id: Number(user.user_id),
      username: String(user.username),
      full_name: String(user.full_name),
      role: user.role as UserRole,
      is_active: Boolean(user.is_active),
    },
  };
}
