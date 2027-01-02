import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  CLINIC_A_ID,
  createInMemoryTestContext,
  TEST_PASSWORD,
} from './testHelpers.js';

async function loginAs(app: Parameters<typeof request>[0], email: string) {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/v1/auth/login')
    .send({ email, password: TEST_PASSWORD });
  expect(res.status).toBe(200);
  return agent;
}

describe('Day 2 queue engine, walk-in, QR, consultation & audit APIs', () => {
  it('supports opening queues, concurrent walk-in tokens, idempotency, and clinic isolation', async () => {
    const { app } = await createInMemoryTestContext();
    const adminA = await loginAs(app, 'admin.a@qless.test');
    const receptionA = await loginAs(app, 'reception.a@qless.test');
    const adminB = await loginAs(app, 'admin.b@qless.test');

    const docRes = await adminA.post('/api/v1/doctors').send({
      fullName: 'Dr. Kavita Rao',
      defaultConsultDurationMinutes: 12,
      roomLabel: 'Room 201',
    });
    expect(docRes.status).toBe(201);
    const doctorId = docRes.body.doctor.doctorId;

    const queueRes = await receptionA.post('/api/v1/queues').send({
      doctorId,
      tokenPrefix: 'op',
    });
    expect(queueRes.status).toBe(201);
    const queueId = queueRes.body.queue.id;
    expect(queueRes.body.queue.tokenPrefix).toBe('OP');

    // Re-opening same doctor+day returns existing queue idempotently
    const reopen = await receptionA.post('/api/v1/queues').send({ doctorId });
    expect(reopen.status).toBe(200);
    expect(reopen.body.queue.id).toBe(queueId);

    // Concurrent registrations produce unique sequential tokens with zero duplicates
    const results = await Promise.all([
      receptionA
        .post(`/api/v1/queues/${queueId}/walk-ins`)
        .send({ patientDisplayName: 'Patient 1' }),
      receptionA
        .post(`/api/v1/queues/${queueId}/walk-ins`)
        .send({ patientDisplayName: 'Patient 2' }),
      receptionA
        .post(`/api/v1/queues/${queueId}/walk-ins`)
        .send({ patientDisplayName: 'Patient 3' }),
    ]);

    const codes = results.map((r) => {
      expect(r.status).toBe(201);
      expect(r.body.patientAccessToken).toBeTruthy();
      return r.body.entry.tokenCode;
    });
    expect(new Set(codes).size).toBe(3);

    // Idempotent duplicate request returns existing entry without burning a new token
    const firstIdem = await receptionA
      .post(`/api/v1/queues/${queueId}/walk-ins`)
      .send({ patientDisplayName: 'Retry Patient', idempotencyKey: 'desk-req-1234' });
    expect(firstIdem.status).toBe(201);
    const replayIdem = await receptionA
      .post(`/api/v1/queues/${queueId}/walk-ins`)
      .send({ patientDisplayName: 'Retry Patient', idempotencyKey: 'desk-req-1234' });
    expect(replayIdem.status).toBe(200);
    expect(replayIdem.body.replayed).toBe(true);
    expect(replayIdem.body.entry.tokenCode).toBe(firstIdem.body.entry.tokenCode);
    expect(replayIdem.body.patientAccessToken).toBeNull();

    // Clinic B cannot read or register into Clinic A's queue
    expect((await adminB.get(`/api/v1/queues/${queueId}`)).status).toBe(404);
    expect(
      (
        await adminB
          .post(`/api/v1/queues/${queueId}/walk-ins`)
          .send({ patientDisplayName: 'Intruder' })
      ).status,
    ).toBe(404);
  });

  it('keeps payment confirmation separate from arrival and blocks eligibility until satisfied', async () => {
    const { app, paymentConfirmations } = await createInMemoryTestContext();
    const adminB = await loginAs(app, 'admin.b@qless.test');

    // Clinic B has requirePaymentConfirmWalkin = true
    const docRes = await adminB.post('/api/v1/doctors').send({
      fullName: 'Dr. Arjun Nair',
      defaultConsultDurationMinutes: 10,
    });
    const doctorId = docRes.body.doctor.doctorId;
    const queueRes = await adminB.post('/api/v1/queues').send({ doctorId, tokenPrefix: 'B' });
    const queueId = queueRes.body.queue.id;

    // QR walk-in starts arrived + payment pending + eligibility pending
    const qrRes = await request(app)
      .post('/api/v1/public/clinics/riverdale-hospital/qr-register')
      .send({ doctorId, patientDisplayName: 'Asha', patientPhone: '9999999999' });

    expect(qrRes.status).toBe(201);
    expect(qrRes.body.arrivalStatus).toBe('arrived');
    expect(qrRes.body.paymentStatus).toBe('pending');
    expect(qrRes.body.eligibilityStatus).toBe('pending');
    expect(qrRes.body.patientAccessToken).toBeTruthy();

    // Cannot call next while nobody is eligible
    expect((await adminB.post(`/api/v1/queues/${queueId}/call-next`)).status).toBe(404);

    const snapshotBefore = await adminB.get(`/api/v1/queues/${queueId}`);
    const entryId = snapshotBefore.body.pendingConfirmation[0].id;

    // Separate payment confirmation promotes entry to eligible and records operational confirmation
    const payRes = await adminB
      .post(`/api/v1/queue-entries/${entryId}/confirm-payment`)
      .send({ note: 'Cash received at counter 2' });
    expect(payRes.status).toBe(200);
    expect(payRes.body.entry.paymentStatus).toBe('confirmed');
    expect(payRes.body.entry.eligibilityStatus).toBe('eligible');
    expect(paymentConfirmations.has(entryId)).toBe(true);

    // Public status never leaks phone number or other patients' data
    const statusRes = await request(app).get(
      `/api/v1/public/patient-status/${qrRes.body.patientAccessToken}`,
    );
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.tokenCode).toBe('B001');
    expect(statusRes.body.patientPhone).toBeUndefined();
    expect(statusRes.body.patientDisplayName).toBeUndefined();
    expect(statusRes.body.waitEstimate.estimateSource).toBe('deterministic_baseline');
  });

  it('enforces doctor scoping, full consultation lifecycle, invalid transitions, and doctor unavailability', async () => {
    const { app } = await createInMemoryTestContext();
    const adminA = await loginAs(app, 'admin.a@qless.test');
    const receptionA = await loginAs(app, 'reception.a@qless.test');

    const doc1 = (
      await adminA.post('/api/v1/doctors').send({ fullName: 'Dr. One', defaultConsultDurationMinutes: 10 })
    ).body.doctor;
    const doc2 = (
      await adminA.post('/api/v1/doctors').send({ fullName: 'Dr. Two', defaultConsultDurationMinutes: 10 })
    ).body.doctor;

    await adminA.post('/api/v1/staff').send({
      email: 'dr.one@qless.test',
      password: TEST_PASSWORD,
      fullName: 'Dr. One',
      role: 'doctor',
      doctorId: doc1.doctorId,
    });
    const doctorOneAgent = await loginAs(app, 'dr.one@qless.test');

    const q1 = (await receptionA.post('/api/v1/queues').send({ doctorId: doc1.doctorId, tokenPrefix: 'A' })).body.queue;
    const q2 = (await receptionA.post('/api/v1/queues').send({ doctorId: doc2.doctorId, tokenPrefix: 'C' })).body.queue;

    // Doctor One cannot access Doctor Two's queue
    expect((await doctorOneAgent.get(`/api/v1/queues/${q2.id}`)).status).toBe(403);
    expect((await doctorOneAgent.post(`/api/v1/queues/${q2.id}/call-next`)).status).toBe(403);

    const walkIn = await receptionA
      .post(`/api/v1/queues/${q1.id}/walk-ins`)
      .send({ patientDisplayName: 'Rohan' });
    const entryId = walkIn.body.entry.id;

    // Invalid jump waiting -> completed is rejected
    expect(
      (await doctorOneAgent.post(`/api/v1/queue-entries/${entryId}/complete-consultation`)).status,
    ).toBe(409);

    // Doctor unavailable blocks call-next
    await doctorOneAgent
      .patch(`/api/v1/queues/${q1.id}/doctor-availability`)
      .send({ isDoctorAvailable: false, reason: 'Short break' });
    expect((await doctorOneAgent.post(`/api/v1/queues/${q1.id}/call-next`)).status).toBe(409);

    await doctorOneAgent
      .patch(`/api/v1/queues/${q1.id}/doctor-availability`)
      .send({ isDoctorAvailable: true });

    // Happy path: call-next -> start -> complete
    const called = await doctorOneAgent.post(`/api/v1/queues/${q1.id}/call-next`);
    expect(called.status).toBe(200);
    expect(called.body.entry.consultationStatus).toBe('called');

    const started = await doctorOneAgent.post(
      `/api/v1/queue-entries/${entryId}/start-consultation`,
    );
    expect(started.status).toBe(200);
    expect(started.body.entry.consultationStatus).toBe('in_consultation');

    const completed = await doctorOneAgent.post(
      `/api/v1/queue-entries/${entryId}/complete-consultation`,
    );
    expect(completed.status).toBe(200);
    expect(completed.body.entry.consultationStatus).toBe('completed');
    expect(completed.body.entry.eligibilityStatus).toBe('removed');

    // Terminal state cannot transition again
    expect(
      (await receptionA.post(`/api/v1/queue-entries/${entryId}/cancel`)).status,
    ).toBe(409);
  });

  it('requires reasons for overrides & timestamp corrections and preserves original values in audit events', async () => {
    const { app } = await createInMemoryTestContext();
    const adminA = await loginAs(app, 'admin.a@qless.test');
    const receptionA = await loginAs(app, 'reception.a@qless.test');

    const doc = (await adminA.post('/api/v1/doctors').send({ fullName: 'Dr. Audit' })).body.doctor;
    const queue = (await receptionA.post('/api/v1/queues').send({ doctorId: doc.doctorId })).body.queue;
    const reg = await receptionA
      .post(`/api/v1/queues/${queue.id}/walk-ins`)
      .send({ patientDisplayName: 'Meera' });
    const entryId = reg.body.entry.id;
    const originalEligibleAt = reg.body.entry.eligibleAt;

    // Missing reason rejected
    expect(
      (
        await receptionA
          .post(`/api/v1/queue-entries/${entryId}/override`)
          .send({ priorityOrder: 5 })
      ).status,
    ).toBe(400);

    // Override with mandatory reason flags entry unreliable for ML
    const overrideRes = await receptionA
      .post(`/api/v1/queue-entries/${entryId}/override`)
      .send({ priorityOrder: 5, reason: 'Staff-authorised urgent assistance' });
    expect(overrideRes.status).toBe(200);
    expect(overrideRes.body.entry.priorityOrder).toBe(5);
    expect(overrideRes.body.entry.isMlReliable).toBe(false);

    // Timestamp correction preserves original value in queue_events
    const correctedIso = '2027-01-02T04:15:00.000Z';
    const corrRes = await receptionA
      .post(`/api/v1/queue-entries/${entryId}/correct-timestamp`)
      .send({
        field: 'eligibleAt',
        correctedAt: correctedIso,
        reason: 'Verified physical check-in slip time',
      });
    expect(corrRes.status).toBe(200);
    expect(corrRes.body.entry.eligibleAt).toBe(correctedIso);

    const eventsRes = await receptionA.get(`/api/v1/queue-entries/${entryId}/events`);
    expect(eventsRes.status).toBe(200);
    const correctionEvent = eventsRes.body.events.find(
      (e: { eventType: string }) => e.eventType === 'timestamp_corrected',
    );
    expect(correctionEvent).toBeDefined();
    expect(correctionEvent.previousState.eligibleAt).toBe(originalEligibleAt);
    expect(correctionEvent.newState.eligibleAt).toBe(correctedIso);
    expect(correctionEvent.isMlReliable).toBe(false);

    // Confirm clinic info does not leak patient details
    const publicInfo = await request(app).get('/api/v1/public/clinics/sunrise-clinic');
    expect(publicInfo.status).toBe(200);
    expect(JSON.stringify(publicInfo.body)).not.toContain('Meera');
    expect(publicInfo.body.clinic.slug).toBe('sunrise-clinic');
    expect(CLINIC_A_ID).toBeTruthy();
  });

  it('rate-limits public QR registration and blocks raw invalid access tokens', async () => {
    const { app } = await createInMemoryTestContext({}, { qrRateLimitMax: 2 });
    const adminA = await loginAs(app, 'admin.a@qless.test');

    const doc = (await adminA.post('/api/v1/doctors').send({ fullName: 'Dr. Public' })).body.doctor;
    await adminA.post('/api/v1/queues').send({ doctorId: doc.doctorId });

    const first = await request(app)
      .post('/api/v1/public/clinics/sunrise-clinic/qr-register')
      .send({ doctorId: doc.doctorId, patientDisplayName: 'Scan 1' });
    const second = await request(app)
      .post('/api/v1/public/clinics/sunrise-clinic/qr-register')
      .send({ doctorId: doc.doctorId, patientDisplayName: 'Scan 2' });
    const third = await request(app)
      .post('/api/v1/public/clinics/sunrise-clinic/qr-register')
      .send({ doctorId: doc.doctorId, patientDisplayName: 'Scan 3' });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');

    // Sequential numeric IDs or short guesses cannot access patient status
    const guess = await request(app).get('/api/v1/public/patient-status/1');
    expect(guess.status).toBe(400);
    const unknownHighEntropy = await request(app).get(
      '/api/v1/public/patient-status/' + 'x'.repeat(43),
    );
    expect(unknownHighEntropy.status).toBe(404);
  });

  it('supports cancellation and no-show for waiting entries', async () => {
    const { app } = await createInMemoryTestContext();
    const adminA = await loginAs(app, 'admin.a@qless.test');
    const doc = (await adminA.post('/api/v1/doctors').send({ fullName: 'Dr. Desk' })).body.doctor;
    const queue = (await adminA.post('/api/v1/queues').send({ doctorId: doc.doctorId })).body.queue;

    const e1 = (await adminA.post(`/api/v1/queues/${queue.id}/walk-ins`).send({ patientDisplayName: 'P1' })).body.entry;
    const e2 = (await adminA.post(`/api/v1/queues/${queue.id}/walk-ins`).send({ patientDisplayName: 'P2' })).body.entry;

    const cancelled = await adminA
      .post(`/api/v1/queue-entries/${e1.id}/cancel`)
      .send({ reason: 'Left early' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.entry.consultationStatus).toBe('cancelled');
    expect(cancelled.body.entry.eligibilityStatus).toBe('removed');

    const noShow = await adminA
      .post(`/api/v1/queue-entries/${e2.id}/no-show`)
      .send({ reason: 'No response' });
    expect(noShow.status).toBe(200);
    expect(noShow.body.entry.consultationStatus).toBe('no_show');
  });
});
