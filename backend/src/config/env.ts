import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_USER: z.string().min(1).default('root'),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().min(1).default('dsms'),
  DB_TLS_MODE: z.enum(['verify', 'local']).default('verify'),
  DB_SSL_CA: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined),
  DB_SSL_CA_CONTENT: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined),
  JWT_SECRET: z.string().min(16).default('dev_only_dsms_secret_change_in_production_32chars'),
  JWT_IDLE_MINUTES: z.coerce.number().int().positive().default(30),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SEED_DEFAULT_PASSWORD: z.string().min(6).default('Dairy@123'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

if (env.NODE_ENV === 'production') {
  if (env.JWT_SECRET === 'dev_only_dsms_secret_change_in_production_32chars') {
    console.error('JWT_SECRET must be set to a unique value in production.');
    process.exit(1);
  }
  if (env.SEED_DEFAULT_PASSWORD === 'Dairy@123') {
    console.error('SEED_DEFAULT_PASSWORD must be set to a unique value in production.');
    process.exit(1);
  }
  if (env.DB_TLS_MODE !== 'verify') {
    console.error('DB_TLS_MODE=verify is required in production.');
    process.exit(1);
  }
}
