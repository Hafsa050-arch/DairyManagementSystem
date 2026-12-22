import bcrypt from 'bcryptjs';
import { pool, DbRow, DbResult } from '../config/db';
import { Errors } from '../utils/errors';
import { buildPaginated, PaginationParams } from '../utils/pagination';
import { UserRole } from '../middleware/auth';
import { logAudit } from '../utils/audit';

export interface UserRecord {
  user_id: number;
  username: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  last_activity_at: string | null;
  created_at: string;
}

export async function listUsers(params: PaginationParams, roleFilter?: string) {
  const where: string[] = [];
  const args: unknown[] = [];

  if (params.search) {
    where.push('(username LIKE ? OR full_name LIKE ?)');
    args.push(`%${params.search}%`, `%${params.search}%`);
  }
  if (roleFilter) {
    where.push('role = ?');
    args.push(roleFilter);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const [countRows] = await pool.query<DbRow[]>(
    `SELECT COUNT(*) AS total FROM users ${whereSql}`,
    args,
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query<DbRow[]>(
    `SELECT user_id, username, full_name, role, is_active, last_activity_at, created_at
     FROM users
     ${whereSql}
     ORDER BY ${params.sortBy} ${params.sortDir}
     LIMIT ? OFFSET ?`,
    [...args, params.limit, params.offset],
  );

  const data: UserRecord[] = rows.map((r) => ({
    user_id: Number(r.user_id),
    username: String(r.username),
    full_name: String(r.full_name),
    role: r.role as UserRole,
    is_active: Boolean(r.is_active),
    last_activity_at: r.last_activity_at ? String(r.last_activity_at) : null,
    created_at: String(r.created_at),
  }));

  return buildPaginated(data, total, params.page, params.limit);
}

export async function listRiders() {
  const [rows] = await pool.query<DbRow[]>(
    `SELECT user_id, username, full_name, is_active
     FROM users
     WHERE role = 'DELIVERY' AND is_active = TRUE
     ORDER BY full_name ASC`,
  );
  return rows;
}

export async function createUser(
  input: { username: string; full_name: string; password: string; role: UserRole },
  actorId: number,
): Promise<UserRecord> {
  const passwordHash = await bcrypt.hash(input.password, 10);
  const [res] = await pool.execute<DbResult>(
    `INSERT INTO users (username, full_name, password_hash, role, is_active)
     VALUES (?, ?, ?, ?, TRUE)`,
    [input.username.trim(), input.full_name.trim(), passwordHash, input.role],
  );

  await logAudit(pool, {
    userId: actorId,
    action: 'USER_CREATED',
    entityType: 'USER',
    entityId: res.insertId,
    details: { username: input.username, role: input.role },
  });

  const [rows] = await pool.query<DbRow[]>(
    `SELECT user_id, username, full_name, role, is_active, last_activity_at, created_at
     FROM users WHERE user_id = ?`,
    [res.insertId],
  );
  const r = rows[0];
  return {
    user_id: Number(r.user_id),
    username: String(r.username),
    full_name: String(r.full_name),
    role: r.role as UserRole,
    is_active: Boolean(r.is_active),
    last_activity_at: null,
    created_at: String(r.created_at),
  };
}

export async function updateUser(
  userId: number,
  input: { full_name?: string; role?: UserRole; is_active?: boolean; password?: string },
  actorId: number,
): Promise<UserRecord> {
  const [existing] = await pool.query<DbRow[]>('SELECT * FROM users WHERE user_id = ?', [userId]);
  if (!existing[0]) throw Errors.notFound('User not found');

  if (userId === actorId && input.is_active === false) {
    throw Errors.badRequest('You cannot deactivate your own account');
  }

  const updates: string[] = [];
  const args: Array<string | number | boolean | null> = [];

  if (input.full_name !== undefined) {
    updates.push('full_name = ?');
    args.push(input.full_name.trim());
  }
  if (input.role !== undefined) {
    updates.push('role = ?');
    args.push(input.role);
  }
  if (input.is_active !== undefined) {
    updates.push('is_active = ?');
    args.push(input.is_active);
  }
  if (input.password) {
    const hash = await bcrypt.hash(input.password, 10);
    updates.push('password_hash = ?');
    args.push(hash);
  }

  if (updates.length > 0) {
    await pool.execute(`UPDATE users SET ${updates.join(', ')} WHERE user_id = ?`, [
      ...args,
      userId,
    ]);
    await logAudit(pool, {
      userId: actorId,
      action: input.password ? 'USER_PASSWORD_RESET' : 'USER_UPDATED',
      entityType: 'USER',
      entityId: userId,
      details: {
        role: input.role,
        is_active: input.is_active,
        passwordReset: Boolean(input.password),
      },
    });
  }

  const [rows] = await pool.query<DbRow[]>(
    `SELECT user_id, username, full_name, role, is_active, last_activity_at, created_at
     FROM users WHERE user_id = ?`,
    [userId],
  );
  const r = rows[0];
  return {
    user_id: Number(r.user_id),
    username: String(r.username),
    full_name: String(r.full_name),
    role: r.role as UserRole,
    is_active: Boolean(r.is_active),
    last_activity_at: r.last_activity_at ? String(r.last_activity_at) : null,
    created_at: String(r.created_at),
  };
}
