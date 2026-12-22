import mysql, { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getMysqlConnectionOptions } from './mysqlConnection';

export type DbExecutor = Pool | PoolConnection;
export type DbRow = RowDataPacket;
export type DbResult = ResultSetHeader;

export const pool: Pool = mysql.createPool({
  ...getMysqlConnectionOptions(),
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  decimalNumbers: true,
  dateStrings: true,
  timezone: '+00:00',
});

/**
 * Execute a callback inside a single MySQL InnoDB transaction.
 * Automatically commits on success and rolls back fully on any thrown error.
 */
export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>,
): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
