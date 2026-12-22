import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { env } from './config/env';
import authRoutes from './routes/auth.routes';
import coreRoutes from './routes/core.routes';
import operationsRoutes from './routes/operations.routes';
import financeRoutes from './routes/finance.routes';
import analyticsRoutes from './routes/analytics.routes';
import { errorHandler } from './middleware/errorHandler';
import { Errors } from './utils/errors';

export function createApp(): express.Application {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'dsms-api', timestamp: new Date().toISOString() });
  });

  // REST API routes under /api
  app.use('/api/auth', authRoutes);
  app.use('/api', coreRoutes);
  app.use('/api', operationsRoutes);
  app.use('/api', financeRoutes);
  app.use('/api', analyticsRoutes);

  // 404 handler for unknown API routes
  app.use('/api/*', (_req, _res, next) => {
    next(Errors.notFound('API endpoint not found'));
  });

  if (env.NODE_ENV === 'production') {
    const publicDir = path.resolve(__dirname, '../public');
    app.use(express.static(publicDir));
    app.get('*', (_req, res, next) => {
      res.sendFile(path.join(publicDir, 'index.html'), (err) => {
        if (err) next(err);
      });
    });
  }

  // Centralized error handler
  app.use(errorHandler);

  return app;
}
