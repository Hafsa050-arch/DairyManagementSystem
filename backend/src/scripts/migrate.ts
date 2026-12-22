import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { env } from '../config/env';
import { getMysqlConnectionOptions } from '../config/mysqlConnection';

async function runMigrations(): Promise<void> {
  // Connect directly to the target database first (supports least-privilege users like dsms_user).
  // Only attempt CREATE DATABASE IF NOT EXISTS when the database does not exist yet.
  let conn: mysql.Connection;
  try {
    conn = await mysql.createConnection({
      ...getMysqlConnectionOptions(),
      multipleStatements: true,
    });
  } catch (err) {
    const mysqlErr = err as { code?: string };
    if (mysqlErr.code !== 'ER_BAD_DB_ERROR') {
      throw err;
    }
    const adminConn = await mysql.createConnection({
      ...getMysqlConnectionOptions(false),
      multipleStatements: true,
    });
    await adminConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${env.DB_NAME.replace(/`/g, '')}\`
       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await adminConn.end();

    conn = await mysql.createConnection({
      ...getMysqlConnectionOptions(),
      multipleStatements: true,
    });
  }

  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        migration_id INT AUTO_INCREMENT PRIMARY KEY,
        filename VARCHAR(255) NOT NULL UNIQUE,
        applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const migrationsDir = path.resolve(__dirname, '../../migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const [appliedRows] = await conn.query('SELECT filename FROM schema_migrations');
    const appliedSet = new Set(
      (appliedRows as { filename: string }[]).map((r) => r.filename),
    );

    let appliedCount = 0;
    for (const file of files) {
      if (appliedSet.has(file)) {
        console.log(`[migrate] Skipping already applied: ${file}`);
        continue;
      }
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      console.log(`[migrate] Applying: ${file}`);
      await conn.query(sql);
      await conn.execute('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
      appliedCount++;
    }

    console.log(
      appliedCount > 0
        ? `[migrate] Done. Applied ${appliedCount} migration(s).`
        : '[migrate] Database is up to date.',
    );
  } finally {
    await conn.end();
  }
}

runMigrations().catch((err) => {
  console.error('[migrate] Migration failed:', err);
  process.exit(1);
});
