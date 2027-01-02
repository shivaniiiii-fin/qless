import type { NextFunction, Request, Response } from 'express';

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

/**
 * Simple fixed-window in-memory rate limiter for public Day 2 endpoints.
 * Sufficient for single-instance deployment; note Redis is intentionally not added.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();

    const existing = buckets.get(key);
    if (!existing || now >= existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      // Periodically prune expired buckets to avoid unbounded growth.
      if (buckets.size > 1000) {
        for (const [bucketKey, bucket] of buckets) {
          if (now >= bucket.resetAt) {
            buckets.delete(bucketKey);
          }
        }
      }
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000),
      );
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message:
            options.message ??
            'Too many requests. Please wait a moment and try again.',
        },
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
