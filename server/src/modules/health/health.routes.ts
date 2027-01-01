import { Router } from 'express';

export interface DatabaseHealthChecker {
  isConfigured(): boolean;
  ping(): Promise<boolean>;
}

export function createHealthRouter(dbChecker: DatabaseHealthChecker): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const configured = dbChecker.isConfigured();
    const connected = configured ? await dbChecker.ping() : false;

    const status = !configured || connected ? 'ok' : 'degraded';
    const httpStatus = status === 'ok' ? 200 : 503;

    res.status(httpStatus).json({
      status,
      service: 'qless-server',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
      database: {
        configured,
        connected,
      },
    });
  });

  return router;
}
