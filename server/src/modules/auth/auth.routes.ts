import { Router, type RequestHandler } from 'express';
import { validateBody } from '../../middleware/validate.js';
import type { createAuthService } from './auth.service.js';
import { loginSchema } from './auth.service.js';

export interface AuthRouterCookieOptions {
  cookieName: string;
  cookieSecure: boolean;
}

export function createAuthRouter(
  requireAuth: RequestHandler,
  authService: ReturnType<typeof createAuthService>,
  cookieOptions: AuthRouterCookieOptions,
): Router {
  const router = Router();

  router.post('/login', validateBody(loginSchema), async (req, res, next) => {
    try {
      const { user, token } = await authService.login(req.body);
      res.cookie(cookieOptions.cookieName, token, {
        httpOnly: true,
        secure: cookieOptions.cookieSecure,
        sameSite: 'lax',
        path: '/',
        maxAge: 8 * 60 * 60 * 1000,
      });
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(cookieOptions.cookieName, {
      httpOnly: true,
      secure: cookieOptions.cookieSecure,
      sameSite: 'lax',
      path: '/',
    });
    res.status(204).send();
  });

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const user = await authService.getCurrentUser(req.auth!);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
