import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  CLINIC_A_ID,
  createInMemoryTestContext,
  TEST_PASSWORD,
} from './testHelpers.js';

describe('staff authentication', () => {
  it('logs in valid staff with an HttpOnly session cookie and hides passwordHash', async () => {
    const { app } = await createInMemoryTestContext();
    const agent = request.agent(app);

    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'ADMIN.A@qless.test', password: TEST_PASSWORD });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.email).toBe('admin.a@qless.test');
    expect(loginRes.body.user.clinicId).toBe(CLINIC_A_ID);
    expect(loginRes.body.user.passwordHash).toBeUndefined();

    const setCookieHeader = String(loginRes.headers['set-cookie']);
    expect(setCookieHeader).toContain('qless_session=');
    expect(setCookieHeader).toContain('HttpOnly');
    expect(setCookieHeader).toContain('SameSite=Lax');

    const meRes = await agent.get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.role).toBe('admin');

    const logoutRes = await agent.post('/api/v1/auth/logout');
    expect(logoutRes.status).toBe(204);

    const afterLogout = await agent.get('/api/v1/auth/me');
    expect(afterLogout.status).toBe(401);
  });

  it('rejects wrong password, unknown email, and inactive account with the same safe error', async () => {
    const { app } = await createInMemoryTestContext();

    const wrongPassword = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin.a@qless.test', password: 'WrongPassword!' });
    const unknownUser = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@qless.test', password: TEST_PASSWORD });
    const inactiveUser = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'inactive.a@qless.test', password: TEST_PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(inactiveUser.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(unknownUser.body.error.message);
    expect(inactiveUser.body.error.message).toBe(unknownUser.body.error.message);
  });

  it('rejects invalid login payloads and missing tokens', async () => {
    const { app } = await createInMemoryTestContext();

    const badEmail = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email', password: '' });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error.code).toBe('VALIDATION_ERROR');

    const invalidToken = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer tampered.token.value');
    expect(invalidToken.status).toBe(401);
  });

  it('rejects malformed JSON bodies cleanly', async () => {
    const { app } = await createInMemoryTestContext();

    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{broken json');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});
