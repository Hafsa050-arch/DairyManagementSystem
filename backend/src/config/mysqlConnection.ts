import { readFileSync } from 'node:fs';
import { env } from './env';

export function getMysqlConnectionOptions(includeDatabase = true) {
  const connection = {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    ...(includeDatabase ? { database: env.DB_NAME } : {}),
  };

  if (env.DB_TLS_MODE === 'local') {
    if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') {
      throw new Error('DB_TLS_MODE=local is only allowed in development or test.');
    }
    if (!/^(localhost|127\.0\.0\.1|::1)$/i.test(env.DB_HOST)) {
      throw new Error('DB_TLS_MODE=local requires DB_HOST to be localhost, 127.0.0.1, or ::1.');
    }
    // Keep password authentication; only the RSA key exchange is allowed to use loopback without TLS.
    return { ...connection, allowPublicKeyRetrieval: true };
  }

  return {
    ...connection,
    ssl: {
      ...(env.DB_SSL_CA_CONTENT
        ? { ca: Buffer.from(env.DB_SSL_CA_CONTENT.replace(/\\n/g, '\n')) }
        : env.DB_SSL_CA
          ? { ca: readFileSync(env.DB_SSL_CA) }
          : {}),
      rejectUnauthorized: true,
      verifyIdentity: true,
    },
  };
}
