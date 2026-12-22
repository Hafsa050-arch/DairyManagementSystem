import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authenticate, clearAuthCookie, setAuthCookie } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { login } from '../services/auth.service';
import { env } from '../config/env';
import { asyncHandler } from './helpers';

const router = Router();

// Strict rate limit on login to prevent brute-force attacks (relaxed in test env)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 1000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many login attempts. Please try again in 15 minutes.',
      details: null,
    },
  },
});

const loginSchema = z.object({
  username: z.string().min(1, 'Username is required').max(50),
  password: z.string().min(1, 'Password is required'),
});

router.post(
  '/login',
  loginLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const result = await login(req.body.username, req.body.password);
    setAuthCookie(res, result.token);
    res.json({ user: result.user, token: result.token });
  }),
);

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  }),
);

export default router;
