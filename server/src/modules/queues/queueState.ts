import { conflictError } from '../../utils/errors.js';
import type {
  ArrivalStatus,
  ConsultationStatus,
  EligibilityStatus,
  EnrichedQueueEntry,
  PaymentStatus,
  QueueEntry,
  WaitEstimate,
} from './queues.types.js';

export const ESTIMATE_DISCLAIMER =
  'This estimate may change as the queue progresses. It is not a guaranteed consultation time.';

const ALLOWED_CONSULTATION_TRANSITIONS: Record<
  ConsultationStatus,
  ReadonlySet<ConsultationStatus>
> = {
  waiting: new Set(['called', 'cancelled', 'no_show']),
  called: new Set(['in_consultation', 'waiting', 'cancelled', 'no_show']),
  in_consultation: new Set(['completed', 'cancelled']),
  completed: new Set(),
  cancelled: new Set(),
  no_show: new Set(),
};

export function canTransitionConsultation(
  from: ConsultationStatus,
  to: ConsultationStatus,
): boolean {
  return ALLOWED_CONSULTATION_TRANSITIONS[from].has(to);
}

export function assertCanTransitionConsultation(
  from: ConsultationStatus,
  to: ConsultationStatus,
): void {
  if (!canTransitionConsultation(from, to)) {
    throw conflictError(
      `Invalid queue transition from '${from}' to '${to}'`,
    );
  }
}

export function isTerminalConsultationStatus(
  status: ConsultationStatus,
): boolean {
  return (
    status === 'completed' ||
    status === 'cancelled' ||
    status === 'no_show'
  );
}

export function deriveEligibilityStatus(
  arrivalStatus: ArrivalStatus,
  paymentStatus: PaymentStatus,
  consultationStatus: ConsultationStatus,
): EligibilityStatus {
  if (isTerminalConsultationStatus(consultationStatus)) {
    return 'removed';
  }
  const paymentSatisfied =
    paymentStatus === 'not_required' || paymentStatus === 'confirmed';
  if (arrivalStatus === 'arrived' && paymentSatisfied) {
    return 'eligible';
  }
  if (arrivalStatus === 'expired') {
    return 'removed';
  }
  return 'pending';
}

export function compareQueueOrder(a: QueueEntry, b: QueueEntry): number {
  if (a.priorityOrder !== b.priorityOrder) {
    return b.priorityOrder - a.priorityOrder;
  }
  const aTime = a.eligibleAt ? Date.parse(a.eligibleAt) : Number.MAX_SAFE_INTEGER;
  const bTime = b.eligibleAt ? Date.parse(b.eligibleAt) : Number.MAX_SAFE_INTEGER;
  if (aTime !== bTime) {
    return aTime - bTime;
  }
  return a.tokenNumber - b.tokenNumber;
}

export function getSortedEligibleWaitingEntries(
  entries: readonly QueueEntry[],
): QueueEntry[] {
  return entries
    .filter(
      (entry) =>
        entry.eligibilityStatus === 'eligible' &&
        entry.consultationStatus === 'waiting',
    )
    .sort(compareQueueOrder);
}

export function computeDeterministicWaitMinutes(params: {
  eligiblePeopleAhead: number;
  activeInConsultation: QueueEntry | null;
  activeCalled: QueueEntry | null;
  defaultConsultDurationMinutes: number;
  now?: Date;
}): number {
  const duration = Math.max(1, params.defaultConsultDurationMinutes);
  const nowMs = (params.now ?? new Date()).getTime();

  let remainingCurrent = 0;
  if (params.activeInConsultation) {
    const startedMs = params.activeInConsultation.consultationStartedAt
      ? Date.parse(params.activeInConsultation.consultationStartedAt)
      : nowMs;
    const elapsedMinutes = Math.max(0, (nowMs - startedMs) / 60_000);
    // Keep at least 1 minute remaining so active consultations never display 0 unfairly.
    remainingCurrent = Math.max(1, duration - elapsedMinutes);
  } else if (params.activeCalled) {
    remainingCurrent = duration;
  }

  return Math.max(
    0,
    Math.round(remainingCurrent + params.eligiblePeopleAhead * duration),
  );
}

export function buildWaitEstimate(
  estimatedWaitMinutes: number,
  now = new Date(),
): WaitEstimate {
  return {
    estimatedWaitMinutes,
    estimateSource: 'deterministic_baseline',
    disclaimer: ESTIMATE_DISCLAIMER,
    computedAt: now.toISOString(),
  };
}

export function enrichQueueEntries(
  entries: readonly QueueEntry[],
  defaultConsultDurationMinutes: number,
  now = new Date(),
): EnrichedQueueEntry[] {
  const waitingSorted = getSortedEligibleWaitingEntries(entries);
  const positionById = new Map<string, number>();
  waitingSorted.forEach((entry, index) => {
    positionById.set(entry.id, index + 1);
  });

  const activeInConsultation =
    entries.find((e) => e.consultationStatus === 'in_consultation') ?? null;
  const activeCalled =
    entries.find((e) => e.consultationStatus === 'called') ?? null;

  const overdueThresholdMs = Math.max(1, defaultConsultDurationMinutes) * 2 * 60_000;

  return entries.map((entry) => {
    const position = positionById.get(entry.id) ?? null;
    const eligiblePeopleAhead = position !== null ? position - 1 : null;
    const estimatedWaitMinutes =
      eligiblePeopleAhead !== null
        ? computeDeterministicWaitMinutes({
            eligiblePeopleAhead,
            activeInConsultation,
            activeCalled,
            defaultConsultDurationMinutes,
            now,
          })
        : null;

    let isOverdue = false;
    if (
      entry.consultationStatus === 'in_consultation' &&
      entry.consultationStartedAt
    ) {
      const elapsedMs =
        now.getTime() - Date.parse(entry.consultationStartedAt);
      isOverdue = elapsedMs > overdueThresholdMs;
    }

    return {
      ...entry,
      queuePosition: position,
      eligiblePeopleAhead,
      estimatedWaitMinutes,
      isOverdue,
    };
  });
}

export function isEligibleForCallNext(entry: QueueEntry): boolean {
  return (
    entry.eligibilityStatus === 'eligible' &&
    entry.consultationStatus === 'waiting'
  );
}

export function getPatientStatusMessage(entry: QueueEntry): string {
  if (entry.consultationStatus === 'completed') {
    return 'Your consultation has been completed. Thank you for visiting.';
  }
  if (entry.consultationStatus === 'cancelled') {
    return 'This queue token has been cancelled. Please contact reception if you need assistance.';
  }
  if (entry.consultationStatus === 'no_show') {
    return 'This token was marked as no-show. Please check with reception if you have arrived.';
  }
  if (entry.consultationStatus === 'in_consultation') {
    return 'Your consultation is currently in progress.';
  }
  if (entry.consultationStatus === 'called') {
    return 'Your token is being called now. Please proceed to the consultation room.';
  }
  if (entry.eligibilityStatus !== 'eligible') {
    if (entry.arrivalStatus !== 'arrived' && entry.paymentStatus === 'pending') {
      return 'Pending confirmation. Please check in at reception and complete the consultation fee payment directly at the counter.';
    }
    if (entry.arrivalStatus !== 'arrived') {
      return 'Pending arrival confirmation. Please report to the reception counter.';
    }
    if (entry.paymentStatus === 'pending') {
      return 'Pending payment confirmation. Consultation fee is payable directly at the clinic reception counter.';
    }
    return 'Your token is pending reception confirmation.';
  }
  return 'You are confirmed in the waiting queue. Your estimated wait may change as consultations progress.';
}
