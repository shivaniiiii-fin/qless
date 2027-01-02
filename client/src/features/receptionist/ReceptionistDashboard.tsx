import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import {
  callNextPatient,
  cancelEntry,
  completeConsultation,
  confirmArrival,
  confirmPayment,
  correctEntryTimestamp,
  fetchQueueEvents,
  fetchQueueSnapshot,
  listClinicDoctors,
  listDailyQueues,
  markNoShow,
  openDailyQueue,
  overrideEntry,
  registerWalkIn,
  startConsultation,
  updateDoctorAvailability,
  updateQueueStatus,
} from '../../services/queues';
import { useElapsedTimer } from '../../hooks/useElapsedTimer';
import type {
  ClinicDoctor,
  DailyQueue,
  QueueEvent,
  QueueSnapshot,
} from '../../types';

function formatStatusLabel(value: string): string {
  return value.replace(/_/g, ' ');
}

export function ReceptionistDashboard() {
  const [doctors, setDoctors] = useState<ClinicDoctor[]>([]);
  const [queues, setQueues] = useState<DailyQueue[]>([]);
  const [selectedQueueId, setSelectedQueueId] = useState<string>('');
  const [snapshot, setSnapshot] = useState<QueueSnapshot | null>(null);
  const [events, setEvents] = useState<QueueEvent[]>([]);
  const [showEvents, setShowEvents] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Open queue form
  const [openDoctorId, setOpenDoctorId] = useState('');
  const [tokenPrefix, setTokenPrefix] = useState('A');

  // Walk-in registration form
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [paymentConfirmedOnCreate, setPaymentConfirmedOnCreate] = useState(false);
  const [isSubmittingWalkIn, setIsSubmittingWalkIn] = useState(false);
  const [lastCreatedToken, setLastCreatedToken] = useState<{
    tokenCode: string;
    statusPath: string | null;
  } | null>(null);

  // Override / correction modal-less inline state
  const [reasonDraft, setReasonDraft] = useState('');
  const [overrideTargetId, setOverrideTargetId] = useState<string | null>(null);
  const [overridePriority, setOverridePriority] = useState(1);
  const [correctionTargetId, setCorrectionTargetId] = useState<string | null>(null);
  const [correctionTime, setCorrectionTime] = useState('');

  const activeStartedAt =
    snapshot?.activeEntry?.consultationStatus === 'in_consultation'
      ? snapshot.activeEntry.consultationStartedAt
      : null;
  const elapsedTimer = useElapsedTimer(activeStartedAt);

  const loadSnapshot = useCallback(async (queueId: string) => {
    if (!queueId) {
      setSnapshot(null);
      return;
    }
    const data = await fetchQueueSnapshot(queueId);
    setSnapshot(data);
    if (showEvents) {
      const eventList = await fetchQueueEvents(queueId);
      setEvents(eventList);
    }
  }, [showEvents]);

  const loadWorkspace = useCallback(async (preferredQueueId?: string) => {
    setError(null);
    try {
      const [doctorList, queueList] = await Promise.all([
        listClinicDoctors(),
        listDailyQueues(),
      ]);
      setDoctors(doctorList);
      setQueues(queueList);
      if (doctorList.length > 0) {
        setOpenDoctorId((prev) => prev || doctorList[0].doctorId);
      }
      const nextQueueId = preferredQueueId || queueList[0]?.id || '';
      if (nextQueueId) {
        setSelectedQueueId(nextQueueId);
        await loadSnapshot(nextQueueId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load queue workspace.');
    } finally {
      setIsLoading(false);
    }
  }, [loadSnapshot]);

  useEffect(() => {
    void loadWorkspace();
    // Run initial fetch once on mount; manual refreshes call loadWorkspace(selectedQueueId).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runAction(label: string, action: () => Promise<unknown>) {
    setError(null);
    setActionMessage(null);
    try {
      await action();
      setActionMessage(label);
      if (selectedQueueId) {
        await loadSnapshot(selectedQueueId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  }

  async function handleOpenQueue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!openDoctorId) {
      setError('Select a doctor to open a daily queue.');
      return;
    }
    setError(null);
    try {
      const res = await openDailyQueue({
        doctorId: openDoctorId,
        tokenPrefix: tokenPrefix.trim().toUpperCase() || 'A',
      });
      const updatedQueues = await listDailyQueues();
      setQueues(updatedQueues);
      setSelectedQueueId(res.queue.id);
      await loadSnapshot(res.queue.id);
      setActionMessage(
        res.created ? 'Daily queue opened.' : 'Opened existing queue for today.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open queue.');
    }
  }

  async function handleRegisterWalkIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedQueueId) {
      setError('Open or select a daily queue first.');
      return;
    }
    if (!patientName.trim()) {
      setError('Enter the patient name.');
      return;
    }
    setIsSubmittingWalkIn(true);
    setError(null);
    setActionMessage(null);
    try {
      const result = await registerWalkIn(selectedQueueId, {
        patientDisplayName: patientName.trim(),
        patientPhone: patientPhone.trim() || null,
        paymentConfirmed: snapshot?.clinicPolicy.requirePaymentConfirmWalkin
          ? paymentConfirmedOnCreate
          : undefined,
      });
      setLastCreatedToken({
        tokenCode: result.entry?.tokenCode ?? result.tokenCode ?? '',
        statusPath: result.statusPath,
      });
      setPatientName('');
      setPatientPhone('');
      setPaymentConfirmedOnCreate(false);
      await loadSnapshot(selectedQueueId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Walk-in registration failed.');
    } finally {
      setIsSubmittingWalkIn(false);
    }
  }

  async function handleToggleEvents() {
    const next = !showEvents;
    setShowEvents(next);
    if (next && selectedQueueId) {
      try {
        setEvents(await fetchQueueEvents(selectedQueueId));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load audit history.');
      }
    }
  }

  if (isLoading) {
    return <p className="text-sm text-slate-600">Loading receptionist workspace...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Receptionist Queue Desk</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Register walk-in patients, confirm arrival and payment separately, and keep the live queue accurate.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadWorkspace(selectedQueueId)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && (
        <div role="alert" className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {actionMessage && (
        <div role="status" className="text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          {actionMessage}
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleOpenQueue} className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
            Open Today&apos;s Queue
          </h2>
          <div className="flex flex-wrap gap-2">
            <label htmlFor="open-doctor" className="sr-only">
              Doctor
            </label>
            <select
              id="open-doctor"
              value={openDoctorId}
              onChange={(e) => setOpenDoctorId(e.target.value)}
              className="flex-1 min-w-[180px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {doctors.length === 0 && <option value="">No doctors configured</option>}
              {doctors.map((doc) => (
                <option key={doc.doctorId} value={doc.doctorId}>
                  {doc.fullName} {doc.roomLabel ? `(${doc.roomLabel})` : ''}
                </option>
              ))}
            </select>
            <label htmlFor="token-prefix" className="sr-only">
              Token prefix
            </label>
            <input
              id="token-prefix"
              type="text"
              maxLength={3}
              value={tokenPrefix}
              onChange={(e) => setTokenPrefix(e.target.value.toUpperCase())}
              aria-label="Token prefix"
              className="w-20 px-3 py-2 text-sm border border-slate-300 rounded-lg uppercase"
            />
            <button
              type="submit"
              disabled={!openDoctorId}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
            >
              Open
            </button>
          </div>
        </form>

        <div className="space-y-3">
          <label htmlFor="active-queue-select" className="block text-sm font-semibold uppercase tracking-wide text-slate-700">
            Active Queue Selection
          </label>
          <select
            id="active-queue-select"
            value={selectedQueueId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedQueueId(id);
              void loadSnapshot(id);
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {queues.length === 0 && <option value="">No queues opened yet</option>}
            {queues.map((q) => {
              const doc = doctors.find((d) => d.doctorId === q.doctorId);
              return (
                <option key={q.id} value={q.id}>
                  {doc?.fullName ?? q.doctorId.slice(0, 8)} — {q.queueDate} ({q.tokenPrefix}, {q.status})
                </option>
              );
            })}
          </select>
        </div>
      </section>

      {snapshot && (
        <>
          {snapshot.overdueAlerts.length > 0 && (
            <div role="alert" className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-sm text-amber-900">
                <p className="font-semibold">Overdue consultation alert</p>
                <p>
                  Token {snapshot.overdueAlerts.map((e) => e.tokenCode).join(', ')} has exceeded twice the expected consultation duration. Verify the real-world status — Qless never auto-completes consultations.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm lg:col-span-1">
              <div className="flex items-center gap-2 mb-3">
                <UserPlus className="w-5 h-5 text-teal-700" aria-hidden="true" />
                <h2 className="text-lg font-semibold text-slate-900">Register Walk-In</h2>
              </div>
              <p className="text-xs text-slate-600 mb-4">
                {snapshot.clinicPolicy.paymentNotice}
              </p>

              <form onSubmit={handleRegisterWalkIn} className="space-y-3" noValidate>
                <div>
                  <label htmlFor="walkin-name" className="block text-sm font-medium text-slate-700 mb-1">
                    Patient name
                  </label>
                  <input
                    id="walkin-name"
                    type="text"
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="Full name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="walkin-phone" className="block text-sm font-medium text-slate-700 mb-1">
                    Phone (optional)
                  </label>
                  <input
                    id="walkin-phone"
                    type="tel"
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    placeholder="For reception contact only"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                {snapshot.clinicPolicy.requirePaymentConfirmWalkin && (
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={paymentConfirmedOnCreate}
                      onChange={(e) => setPaymentConfirmedOnCreate(e.target.checked)}
                      className="mt-1"
                    />
                    <span>Confirm consultation fee received at reception counter</span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={isSubmittingWalkIn || snapshot.queue.status !== 'open'}
                  className="w-full py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
                >
                  {isSubmittingWalkIn ? 'Allocating token...' : 'Issue Walk-In Token'}
                </button>
              </form>

              {lastCreatedToken && (
                <div className="mt-4 p-3 rounded-lg bg-teal-50 border border-teal-200 text-sm">
                  <p className="font-semibold text-teal-900">
                    Token issued: {lastCreatedToken.tokenCode}
                  </p>
                  {lastCreatedToken.statusPath && (
                    <p className="text-xs text-teal-800 mt-1 break-all">
                      One-time patient status link:{' '}
                      <a
                        href={lastCreatedToken.statusPath}
                        className="underline font-medium"
                      >
                        {lastCreatedToken.statusPath}
                      </a>
                    </p>
                  )}
                </div>
              )}

              <div className="mt-5 pt-4 border-t border-slate-200 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Queue Controls
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void runAction('Queue status updated.', () =>
                        updateQueueStatus(
                          snapshot.queue.id,
                          snapshot.queue.status === 'open' ? 'paused' : 'open',
                        ),
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-100"
                  >
                    {snapshot.queue.status === 'open' ? 'Pause Queue' : 'Resume Queue'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void runAction('Doctor availability updated.', () =>
                        updateDoctorAvailability(
                          snapshot.queue.id,
                          !snapshot.queue.isDoctorAvailable,
                        ),
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-100"
                  >
                    {snapshot.queue.isDoctorAvailable
                      ? 'Mark Doctor Unavailable'
                      : 'Mark Doctor Available'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void runAction('Queue closed.', () =>
                        updateQueueStatus(snapshot.queue.id, 'closed'),
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50"
                  >
                    Close Queue
                  </button>
                </div>
              </div>
            </section>

            <div className="lg:col-span-2 space-y-5">
              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {snapshot.doctor.fullName}
                    </h2>
                    <p className="text-xs text-slate-600">
                      {snapshot.doctor.departmentName ?? 'General'} · Queue status:{' '}
                      <strong className="capitalize">{snapshot.queue.status}</strong> · Doctor:{' '}
                      <strong>
                        {snapshot.queue.isDoctorAvailable ? 'Available' : 'Unavailable'}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void runAction('Called next eligible patient.', () =>
                        callNextPatient(snapshot.queue.id),
                      )
                    }
                    disabled={
                      snapshot.queue.status !== 'open' ||
                      !snapshot.queue.isDoctorAvailable ||
                      Boolean(snapshot.activeEntry) ||
                      snapshot.eligibleWaiting.length === 0
                    }
                    className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
                  >
                    Call Next Patient
                  </button>
                </div>

                {snapshot.activeEntry && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase text-teal-800">
                        Active Token ({formatStatusLabel(snapshot.activeEntry.consultationStatus)})
                      </p>
                      <p className="text-xl font-bold text-slate-900 mt-0.5">
                        {snapshot.activeEntry.tokenCode} — {snapshot.activeEntry.patientDisplayName}
                      </p>
                      {elapsedTimer && (
                        <p className="text-sm text-teal-900 mt-1 inline-flex items-center gap-1.5">
                          <Clock className="w-4 h-4" aria-hidden="true" />
                          Elapsed: <span className="font-mono font-semibold">{elapsedTimer}</span>
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {snapshot.activeEntry.consultationStatus === 'called' && (
                        <button
                          type="button"
                          onClick={() =>
                            void runAction('Consultation started.', () =>
                              startConsultation(snapshot.activeEntry!.id),
                            )
                          }
                          className="px-3 py-1.5 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
                        >
                          Start Consultation
                        </button>
                      )}
                      {snapshot.activeEntry.consultationStatus === 'in_consultation' && (
                        <button
                          type="button"
                          onClick={() =>
                            void runAction('Consultation completed.', () =>
                              completeConsultation(snapshot.activeEntry!.id),
                            )
                          }
                          className="px-3 py-1.5 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                        >
                          Complete
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void runAction('Marked no-show.', () =>
                            markNoShow(snapshot.activeEntry!.id, 'Did not respond when called'),
                          )
                        }
                        className="px-3 py-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                      >
                        No-show
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-3 mt-4 text-center">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                    <p className="text-xs text-slate-500">Eligible Waiting</p>
                    <p className="text-lg font-bold text-slate-900">
                      {snapshot.summary.eligibleWaitingCount}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                    <p className="text-xs text-slate-500">Pending Confirm</p>
                    <p className="text-lg font-bold text-slate-900">
                      {snapshot.summary.pendingConfirmationCount}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                    <p className="text-xs text-slate-500">Completed</p>
                    <p className="text-lg font-bold text-slate-900">
                      {snapshot.summary.completedCount}
                    </p>
                  </div>
                </div>
              </section>

              {snapshot.pendingConfirmation.length > 0 && (
                <section className="bg-white border border-amber-200 rounded-xl p-5 shadow-sm">
                  <h3 className="text-base font-semibold text-slate-900 mb-3">
                    Pending Confirmation ({snapshot.pendingConfirmation.length})
                  </h3>
                  <ul className="divide-y divide-slate-200">
                    {snapshot.pendingConfirmation.map((entry) => (
                      <li key={entry.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {entry.tokenCode} — {entry.patientDisplayName}
                          </p>
                          <p className="text-xs text-slate-600 capitalize">
                            Arrival: {formatStatusLabel(entry.arrivalStatus)} · Payment:{' '}
                            {formatStatusLabel(entry.paymentStatus)}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {entry.arrivalStatus !== 'arrived' && (
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(`Arrival confirmed for ${entry.tokenCode}.`, () =>
                                  confirmArrival(entry.id),
                                )
                              }
                              className="px-3 py-1.5 text-xs font-medium bg-sky-700 text-white rounded-lg hover:bg-sky-800"
                            >
                              Confirm Arrival
                            </button>
                          )}
                          {entry.paymentStatus === 'pending' && (
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(`Payment confirmation recorded for ${entry.tokenCode}.`, () =>
                                  confirmPayment(entry.id, 'Fee received at reception counter'),
                                )
                              }
                              className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
                            >
                              Confirm Payment
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(`${entry.tokenCode} cancelled.`, () =>
                                cancelEntry(entry.id, 'Cancelled at reception'),
                              )
                            }
                            className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-base font-semibold text-slate-900">
                    Eligible Waiting Queue ({snapshot.eligibleWaiting.length})
                  </h3>
                  <span className="text-xs text-slate-500">
                    Baseline deterministic estimate
                  </span>
                </div>

                {snapshot.eligibleWaiting.length === 0 ? (
                  <p className="text-sm text-slate-500">No eligible patients waiting.</p>
                ) : (
                  <ul className="divide-y divide-slate-200">
                    {snapshot.eligibleWaiting.map((entry) => (
                      <li key={entry.id} className="py-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">
                              #{entry.queuePosition} · {entry.tokenCode} — {entry.patientDisplayName}
                              {entry.priorityOrder > 0 && (
                                <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                                  Priority {entry.priorityOrder}
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-slate-600">
                              Est. wait: ~{entry.estimatedWaitMinutes ?? 0} min · Source:{' '}
                              {entry.source === 'qr_walk_in' ? 'QR walk-in' : 'Reception walk-in'}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setOverrideTargetId(
                                  overrideTargetId === entry.id ? null : entry.id,
                                );
                                setReasonDraft('');
                              }}
                              className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-100"
                            >
                              Override
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCorrectionTargetId(
                                  correctionTargetId === entry.id ? null : entry.id,
                                );
                                setReasonDraft('');
                              }}
                              className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-100"
                            >
                              Correct Time
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(`${entry.tokenCode} marked no-show.`, () =>
                                  markNoShow(entry.id, 'Marked by reception'),
                                )
                              }
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-100"
                            >
                              No-show
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(`${entry.tokenCode} cancelled.`, () =>
                                  cancelEntry(entry.id, 'Cancelled by reception'),
                                )
                              }
                              className="px-2.5 py-1 text-xs font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>

                        {overrideTargetId === entry.id && (
                          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap gap-2 items-center">
                            <label className="text-xs font-medium text-slate-700">
                              Priority:
                              <input
                                type="number"
                                min={0}
                                max={10}
                                value={overridePriority}
                                onChange={(e) => setOverridePriority(Number(e.target.value))}
                                className="ml-1 w-16 px-2 py-1 border border-slate-300 rounded"
                              />
                            </label>
                            <input
                              type="text"
                              value={reasonDraft}
                              onChange={(e) => setReasonDraft(e.target.value)}
                              placeholder="Mandatory reason for override"
                              className="flex-1 min-w-[200px] px-2.5 py-1 text-xs border border-slate-300 rounded"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(`Override recorded for ${entry.tokenCode}.`, async () => {
                                  await overrideEntry(entry.id, {
                                    priorityOrder: overridePriority,
                                    reason: reasonDraft,
                                  });
                                  setOverrideTargetId(null);
                                  setReasonDraft('');
                                })
                              }
                              className="px-3 py-1 text-xs font-semibold text-white bg-amber-700 rounded hover:bg-amber-800"
                            >
                              Save Override
                            </button>
                          </div>
                        )}

                        {correctionTargetId === entry.id && (
                          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap gap-2 items-center">
                            <input
                              type="datetime-local"
                              value={correctionTime}
                              onChange={(e) => setCorrectionTime(e.target.value)}
                              aria-label="Corrected eligible time"
                              className="px-2 py-1 text-xs border border-slate-300 rounded"
                            />
                            <input
                              type="text"
                              value={reasonDraft}
                              onChange={(e) => setReasonDraft(e.target.value)}
                              placeholder="Mandatory reason for correction"
                              className="flex-1 min-w-[200px] px-2.5 py-1 text-xs border border-slate-300 rounded"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(`Timestamp corrected for ${entry.tokenCode}.`, async () => {
                                  await correctEntryTimestamp(entry.id, {
                                    field: 'eligibleAt',
                                    correctedAt: new Date(correctionTime).toISOString(),
                                    reason: reasonDraft,
                                  });
                                  setCorrectionTargetId(null);
                                  setReasonDraft('');
                                })
                              }
                              className="px-3 py-1 text-xs font-semibold text-white bg-slate-800 rounded hover:bg-slate-900"
                            >
                              Save Correction
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                <button
                  type="button"
                  onClick={() => void handleToggleEvents()}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 hover:text-teal-700"
                >
                  <ClipboardList className="w-4 h-4" aria-hidden="true" />
                  {showEvents ? 'Hide Audit History' : 'View Audit History'}
                </button>
                {showEvents && (
                  <ul className="mt-3 divide-y divide-slate-200 max-h-72 overflow-y-auto text-xs">
                    {events.length === 0 && (
                      <li className="py-2 text-slate-500">No events recorded yet.</li>
                    )}
                    {events.map((ev) => (
                      <li key={ev.id} className="py-2 flex flex-wrap justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-800">
                            {formatStatusLabel(ev.eventType)}
                          </span>
                          {ev.reason && (
                            <span className="text-slate-600"> — {ev.reason}</span>
                          )}
                          {!ev.isMlReliable && (
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                              Manual correction
                            </span>
                          )}
                        </div>
                        <span className="text-slate-500">
                          {new Date(ev.recordedAt).toLocaleTimeString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
