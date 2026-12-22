import { createApp } from './app';
import { env } from './config/env';
import { closePool, pool } from './config/db';

const app = createApp();

async function start(): Promise<void> {
  try {
    await pool.query('SELECT 1');
    console.log(`[server] Connected to MySQL database "${env.DB_NAME}" at ${env.DB_HOST}:${env.DB_PORT}`);
  } catch (err) {
    console.error('[server] Failed to connect to MySQL database:', (err as Error).message);
    process.exit(1);
  }

  const host = env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';
  const server = app.listen(env.PORT, host, () => {
    console.log(`[server] DSMS API running at http://localhost:${env.PORT}/api`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
