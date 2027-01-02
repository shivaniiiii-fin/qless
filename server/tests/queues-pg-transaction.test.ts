import { describe, expect, it } from 'vitest';
import { createPgQueuesRepository } from '../src/modules/queues/queues.repository.js';
import type { DatabaseHandle } from '../src/config/database.js';

describe('PostgreSQL repository SQL & transaction safety (mocked client)', () => {
  it('uses FOR UPDATE row locking and rolls back transaction cleanly when insert fails', async () => {
    const sqlLog: string[] = [];
    let rolledBack = false;

    const mockDb: DatabaseHandle = {
      isConfigured: () => true,
      ping: async () => true,
      close: async () => undefined,
      query: async () => ({ rows: [], rowCount: 0 }),
      async withTransaction(fn) {
        try {
          return await fn({
            async query(text) {
              sqlLog.push(text.replace(/\s+/g, ' ').trim());
              if (text.includes('FROM queues') && text.includes('FOR UPDATE')) {
                return {
                  rows: [
                    {
                      id: 'q1',
                      clinic_id: 'c1',
                      doctor_id: 'd1',
                      queue_date: '2027-01-02',
                      token_prefix: 'A',
                      last_token_number: 0,
                      status: 'open',
                      is_doctor_available: true,
                      created_at: new Date(),
                      updated_at: new Date(),
                    },
                  ] as never,
                  rowCount: 1,
                };
              }
              if (text.includes('UPDATE queues')) {
                return {
                  rows: [{ last_token_number: 1, token_prefix: 'A' }] as never,
                  rowCount: 1,
                };
              }
              if (text.includes('INSERT INTO queue_entries')) {
                throw new Error('simulated constraint failure');
              }
              return { rows: [], rowCount: 0 };
            },
          });
        } catch (err) {
          rolledBack = true;
          throw err;
        }
      },
    };

    const repo = createPgQueuesRepository(mockDb);
    await expect(
      repo.registerEntryWithToken({
        queueId: 'q1',
        clinicId: 'c1',
        doctorId: 'd1',
        source: 'walk_in',
        patientDisplayName: 'Test Patient',
        patientPhone: null,
        arrivalStatus: 'arrived',
        paymentStatus: 'not_required',
        idempotencyKey: 'idem-key-1',
        actorUserId: 'u1',
        actorType: 'staff',
      }),
    ).rejects.toThrow(/simulated constraint failure/);

    expect(rolledBack).toBe(true);
    expect(sqlLog.some((s) => s.includes('FOR UPDATE'))).toBe(true);
    const idempotencyCheckIdx = sqlLog.findIndex((s) =>
      s.includes('idempotency_key = $2'),
    );
    const incrementIdx = sqlLog.findIndex((s) =>
      s.includes('last_token_number = last_token_number + 1'),
    );
    expect(idempotencyCheckIdx).toBeGreaterThan(-1);
    expect(incrementIdx).toBeGreaterThan(idempotencyCheckIdx);
  });

  it('uses FOR UPDATE SKIP LOCKED when calling the next eligible patient', async () => {
    const sqlLog: string[] = [];
    const mockDb: DatabaseHandle = {
      isConfigured: () => true,
      ping: async () => true,
      close: async () => undefined,
      query: async () => ({ rows: [], rowCount: 0 }),
      async withTransaction(fn) {
        return fn({
          async query(text) {
            sqlLog.push(text.replace(/\s+/g, ' ').trim());
            if (text.includes('FROM queues') && text.includes('FOR UPDATE')) {
              return {
                rows: [
                  {
                    id: 'q1',
                    clinic_id: 'c1',
                    doctor_id: 'd1',
                    queue_date: '2027-01-02',
                    token_prefix: 'A',
                    last_token_number: 2,
                    status: 'open',
                    is_doctor_available: true,
                    created_at: new Date(),
                    updated_at: new Date(),
                  },
                ] as never,
                rowCount: 1,
              };
            }
            if (text.includes("consultation_status IN ('called', 'in_consultation')")) {
              return { rows: [], rowCount: 0 };
            }
            if (text.includes('FOR UPDATE SKIP LOCKED')) {
              return {
                rows: [{ id: 'e1', consultation_status: 'waiting' }] as never,
                rowCount: 1,
              };
            }
            if (text.includes('UPDATE queue_entries')) {
              return {
                rows: [
                  {
                    id: 'e1',
                    queue_id: 'q1',
                    clinic_id: 'c1',
                    doctor_id: 'd1',
                    token_number: 1,
                    token_code: 'A001',
                    source: 'walk_in',
                    patient_display_name: 'Patient A',
                    patient_phone: null,
                    patient_access_token_hash: 'h',
                    idempotency_key: null,
                    arrival_status: 'arrived',
                    payment_status: 'not_required',
                    eligibility_status: 'eligible',
                    consultation_status: 'called',
                    priority_order: 0,
                    eligible_at: new Date(),
                    called_at: new Date(),
                    consultation_started_at: null,
                    consultation_completed_at: null,
                    ended_at: null,
                    is_ml_reliable: true,
                    created_by_user_id: 'u1',
                    created_at: new Date(),
                    updated_at: new Date(),
                  },
                ] as never,
                rowCount: 1,
              };
            }
            return { rows: [], rowCount: 0 };
          },
        });
      },
    };

    const repo = createPgQueuesRepository(mockDb);
    const entry = await repo.callNextEligible({
      queueId: 'q1',
      clinicId: 'c1',
      actorUserId: 'u1',
    });
    expect(entry.consultationStatus).toBe('called');
    expect(sqlLog.some((s) => s.includes('FOR UPDATE SKIP LOCKED'))).toBe(true);
  });
});
