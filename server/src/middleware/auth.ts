import type { NextFunction, Request, Response } from 'express';
import { verifyAuthToken } from '../modules/auth/jwt.js';
import type { AuthContext, StaffRole } from '../modules/auth/auth.types.js';
import { forbiddenError, unauthorizedError } from '../utils/errors.js';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export interface AuthMiddlewareOptions {
  jwtSecret: string | null;
  cookieName: string;
}

function extractToken(req: Request, cookieName: string): string | null {
  const cookieToken = req.cookies?.[cookieName];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) {
      return bearer;
    }
  }

  return null;
}

export function createRequireAuth(options: AuthMiddlewareOptions) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!options.jwtSecret) {
      next(
        unauthorizedError(
          'Authentication is not configured on the server yet',
        ),
      );
      return;
    }

    const token = extractToken(req, options.cookieName);
    if (!token) {
      next(unauthorizedError('Authentication required'));
      return;
    }

    try {
      const payload = verifyAuthToken(token, options.jwtSecret);
      req.auth = {
        userId: payload.sub,
        clinicId: payload.clinicId,
        doctorId: payload.doctorId,
        role: payload.role,
        email: payload.email,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(...allowedRoles: StaffRole[]) {
  const allowed = new Set<StaffRole>(allowedRoles);
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(unauthorizedError('Authentication required'));
      return;
    }
    if (!allowed.has(req.auth.role)) {
      next(
        forbiddenError(
          `This action requires one of the following roles: ${allowedRoles.join(', ')}`,
        ),
      );
      return;
    }
    next();
  };
}

/**
 * Prevents cross-clinic access when a route targets a clinic ID directly
 * (e.g. /api/v1/clinics/:clinicId/...). Never trust a client-supplied clinicId
 * without matching it against the authenticated session's clinicId.
 */
export function requireClinicScope(paramName = 'clinicId') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(unauthorizedError('Authentication required'));
      return;
    }
    const requestedClinicId = req.params[paramName];
    if (!requestedClinicId || requestedClinicId !== req.auth.clinicId) {
      next(forbiddenError('Access to another clinic is not allowed'));
      return;
    }
    next();
  };
}
