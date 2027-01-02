import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createInMemoryTestContext } from './testHelpers.js';
import { createApp } from '../src/app.js';
import { createTestConfig } from './testHelpers.js';

describe('GET /api/v1/health', () => {
  it('returns 200 ok when DATABASE_URL is not configured yet', async () => {
    const { app } = await createInMemoryTestContext();
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('qless-server');
    expect(res.body.database).toEqual({ configured: false, connected: false });
  });

  it('returns 503 degraded when database is configured but unreachable', async () => {
    const { app: baseApp } = await createInMemoryTestContext();
    expect(baseApp).toBeDefined();

    const emptyRepo = {} as never;
    const app = createApp({
      config: createTestConfig(),
      dbChecker: {
        isConfigured: () => true,
        ping: async () => false,
      },
      clinicsRepo: emptyRepo,
      departmentsRepo: emptyRepo,
      doctorsRepo: emptyRepo,
      staffRepo: emptyRepo,
      queuesRepo: emptyRepo,
    });

    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('degraded');
    expect(res.body.database).toEqual({ configured: true, connected: false });
  });

  it('returns 404 JSON for unknown routes', async () => {
    const { app } = await createInMemoryTestContext();
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});
