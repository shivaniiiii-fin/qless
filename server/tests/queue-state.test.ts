import { describe, expect, it } from 'vitest';
import {
  assertCanTransitionConsultation,
  canTransitionConsultation,
  computeDeterministicWaitMinutes,
  deriveEligibilityStatus,
  enrichQueueEntries,
} from '../src/modules/queues/queueState.js';
import {
  formatTokenCode,
  generatePatientAccessToken,
  hashPatientAccessToken,
} from '../src/modules/queues/tokens.js';
import type { QueueEntry } from '../src/modules/queues/queues.types.js';

function makeEntry(overrides: Partial<QueueEntry>): QueueEntry {
  return {
    id: overrides.id ?? 'e1',
    queueId: 'q1',
    clinicId: 'c1',
    doctorId: 'd1',
    tokenNumber: 1,
    tokenCode: 'A001',
    source: 'walk_in',
    patientDisplayName: 'Patient',
    patientPhone: null,
    arrivalStatus: 'arrived',
    paymentStatus: 'not_required',
    eligibilityStatus: 'eligible',
    consultationStatus: 'waiting',
    priorityOrder: 0,
    eligibleAt: '2027-01-02T05:00:00.000Z',
    calledAt: null,
    consultationStartedAt: null,
    consultationCompletedAt: null,
    endedAt: null,
    isMlReliable: true,
    createdByUserId: null,
    createdAt: '2027-01-02T05:00:00.000Z',
    updatedAt: '2027-01-02T05:00:00.000Z',
    ...overrides,
  };
}

describe('queue state rules and deterministic estimates', () => {
  it('generates high-entropy access tokens and deterministic SHA-256 hashes', () => {
    const first = generatePatientAccessToken();
    const second = generatePatientAccessToken();

    expect(first.rawToken.length).toBeGreaterThanOrEqual(40);
    expect(first.rawToken).not.toBe(second.rawToken);
    expect(first.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.tokenHash).toBe(hashPatientAccessToken(first.rawToken));
    expect(first.tokenHash).not.toBe(first.rawToken);
    expect(formatTokenCode('a', 7)).toBe('A007');
    expect(formatTokenCode('OP', 120)).toBe('OP120');
  });

  it('validates allowed and disallowed consultation state transitions', () => {
    expect(canTransitionConsultation('waiting', 'called')).toBe(true);
    expect(canTransitionConsultation('called', 'in_consultation')).toBe(true);
    expect(canTransitionConsultation('in_consultation', 'completed')).toBe(true);
    expect(canTransitionConsultation('waiting', 'completed')).toBe(false);
    expect(canTransitionConsultation('completed', 'waiting')).toBe(false);
    expect(canTransitionConsultation('cancelled', 'called')).toBe(false);
    expect(canTransitionConsultation('no_show', 'in_consultation')).toBe(false);

    expect(() =>
      assertCanTransitionConsultation('waiting', 'in_consultation'),
    ).toThrow(/Invalid queue transition/);
  });

  it('derives eligibility separately from arrival and payment confirmation', () => {
    expect(deriveEligibilityStatus('arrived', 'not_required', 'waiting')).toBe('eligible');
    expect(deriveEligibilityStatus('arrived', 'pending', 'waiting')).toBe('pending');
    expect(deriveEligibilityStatus('not_arrived', 'confirmed', 'waiting')).toBe('pending');
    expect(deriveEligibilityStatus('arrived', 'confirmed', 'waiting')).toBe('eligible');
    expect(deriveEligibilityStatus('arrived', 'confirmed', 'completed')).toBe('removed');
  });

  it('orders waiting entries by priority then eligibleAt and ignores pending entries for position', () => {
    const now = new Date('2027-01-02T05:30:00.000Z');
    const enriched = enrichQueueEntries(
      [
        makeEntry({
          id: 'pending-early',
          tokenNumber: 1,
          tokenCode: 'A001',
          eligibilityStatus: 'pending',
          paymentStatus: 'pending',
          eligibleAt: null,
        }),
        makeEntry({
          id: 'normal-later',
          tokenNumber: 3,
          tokenCode: 'A003',
          eligibleAt: '2027-01-02T05:10:00.000Z',
        }),
        makeEntry({
          id: 'normal-first',
          tokenNumber: 2,
          tokenCode: 'A002',
          eligibleAt: '2027-01-02T05:05:00.000Z',
        }),
        makeEntry({
          id: 'priority-entry',
          tokenNumber: 4,
          tokenCode: 'A004',
          priorityOrder: 2,
          eligibleAt: '2027-01-02T05:20:00.000Z',
        }),
      ],
      10,
      now,
    );

    const byId = new Map(enriched.map((e) => [e.id, e]));
    expect(byId.get('pending-early')?.queuePosition).toBeNull();
    expect(byId.get('priority-entry')?.queuePosition).toBe(1);
    expect(byId.get('normal-first')?.queuePosition).toBe(2);
    expect(byId.get('normal-later')?.queuePosition).toBe(3);
    expect(byId.get('normal-later')?.eligiblePeopleAhead).toBe(2);
    expect(byId.get('normal-later')?.estimatedWaitMinutes).toBe(20);
  });

  it('accounts for elapsed active consultation time without going negative', () => {
    const now = new Date('2027-01-02T05:20:00.000Z');
    const active = makeEntry({
      id: 'active',
      consultationStatus: 'in_consultation',
      consultationStartedAt: '2027-01-02T05:14:00.000Z',
    });

    // 10 min duration - 6 min elapsed = 4 min remaining + 2 ahead * 10 min = 24 min
    expect(
      computeDeterministicWaitMinutes({
        eligiblePeopleAhead: 2,
        activeInConsultation: active,
        activeCalled: null,
        defaultConsultDurationMinutes: 10,
        now,
      }),
    ).toBe(24);

    // Overdue active consultation still keeps at least 1 minute remaining
    const overdue = makeEntry({
      id: 'overdue',
      consultationStatus: 'in_consultation',
      consultationStartedAt: '2027-01-02T04:00:00.000Z',
    });
    expect(
      computeDeterministicWaitMinutes({
        eligiblePeopleAhead: 0,
        activeInConsultation: overdue,
        activeCalled: null,
        defaultConsultDurationMinutes: 10,
        now,
      }),
    ).toBe(1);
  });
});
