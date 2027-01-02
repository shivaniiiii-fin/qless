import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Clock, RefreshCw, Stethoscope } from 'lucide-react';
import {
  callNextPatient,
  completeConsultation,
  fetchQueueSnapshot,
  listDailyQueues,
  startConsultation,
  updateDoctorAvailability,
} from '../../services/queues';
import { useElapsedTimer } from '../../hooks/useElapsedTimer';
import type { DailyQueue, QueueSnapshot } from '../../types';

export function DoctorDashboard() {
  const [queues, setQueues] = useState<DailyQueue[]>([]);
  const [selectedQueueId, setSelectedQueueId] = useState('');
  const [snapshot, setSnapshot] = useState<QueueSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const startedAt =
    snapshot?.activeEntry?.consultationStatus === 'in_consultation'
      ? snapshot.activeEntry.consultationStartedAt
      : null;
  const elapsed = useElapsedTimer(startedAt);

  const loadSnapshot = useCallback(async (queueId: string) => {
    const data = await fetchQueueSnapshot(queueId);
    setSnapshot(data);
  }, []);

  const loadQueues = useCallback(async (preferredQueueId?: string) => {
    setError(null);
    try {
      const list = await listDailyQueues();
      setQueues(list);
      const id = preferredQueueId || list[0]?.id || '';
      if (id) {
        setSelectedQueueId(id);
        await loadSnapshot(id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load doctor queue.');
    } finally {
      setIsLoading(false);
    }
  }, [loadSnapshot]);

  useEffect(() => {
    void loadQueues();
    // Run initial fetch once on mount; manual refreshes call loadQueues(selectedQueueId).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runAction(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      if (selectedQueueId) {
        await loadSnapshot(selectedQueueId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  }

  if (isLoading) {
    return <p className="text-sm text-slate-600">Loading doctor console...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Stethoscope className="w-6 h-6 text-teal-700" aria-hidden="true" />
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Doctor Queue Console</h1>
            <p className="text-sm text-slate-600">
              Call the next eligible patient and record consultation start and completion.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadQueues(selectedQueueId)}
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

      {queues.length > 1 && (
        <select
          aria-label="Select doctor queue"
          value={selectedQueueId}
          onChange={(e) => {
            setSelectedQueueId(e.target.value);
            void loadSnapshot(e.target.value);
          }}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          {queues.map((q) => (
            <option key={q.id} value={q.id}>
              {q.queueDate} — Prefix {q.tokenPrefix} ({q.status})
            </option>
          ))}
        </select>
      )}

      {!snapshot ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
          No daily queue is currently assigned or opened for today. Reception can open your queue to begin.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {snapshot.doctor.departmentName ?? 'Clinic'} · {snapshot.doctor.roomLabel ?? 'Consultation Room'}
                </p>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                  {snapshot.doctor.fullName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() =>
                  void runAction(() =>
                    updateDoctorAvailability(
                      snapshot.queue.id,
                      !snapshot.queue.isDoctorAvailable,
                    ),
                  )
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-full border ${
                  snapshot.queue.isDoctorAvailable
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-900 border-amber-300'
                }`}
              >
                {snapshot.queue.isDoctorAvailable ? 'Available' : 'Unavailable (Paused)'}
              </button>
            </div>

            {!snapshot.queue.isDoctorAvailable && (
              <div role="status" className="rounded-lg bg-amber-50 border border-amber-200 p-3.5 text-sm text-amber-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                You are marked unavailable. Mark yourself available to call the next patient.
              </div>
            )}

            {snapshot.activeEntry ? (
              <div className="rounded-xl bg-teal-50 border border-teal-200 p-6 space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                    {snapshot.activeEntry.consultationStatus === 'in_consultation'
                      ? 'Consultation in progress'
                      : 'Called — waiting for patient'}
                  </p>
                  <p className="text-4xl font-bold text-slate-900 mt-1">
                    {snapshot.activeEntry.tokenCode}
                  </p>
                  <p className="text-base text-slate-700 mt-1">
                    {snapshot.activeEntry.patientDisplayName}
                  </p>
                </div>

                {elapsed && (
                  <p className="text-sm text-teal-900 inline-flex items-center gap-2">
                    <Clock className="w-4 h-4" aria-hidden="true" />
                    Active timer: <span className="font-mono text-lg font-bold">{elapsed}</span>
                    <span className="text-xs text-teal-800">
                      (Never auto-completes)
                    </span>
                  </p>
                )}

                {snapshot.activeEntry.isOverdue && (
                  <p className="text-xs font-medium text-amber-900 bg-amber-100 rounded px-2.5 py-1.5 inline-block">
                    Duration exceeds 2× expected ({snapshot.doctor.defaultConsultDurationMinutes} min)
                  </p>
                )}

                <div className="flex flex-wrap gap-3">
                  {snapshot.activeEntry.consultationStatus === 'called' && (
                    <button
                      type="button"
                      disabled={!snapshot.queue.isDoctorAvailable}
                      onClick={() =>
                        void runAction(() =>
                          startConsultation(snapshot.activeEntry!.id),
                        )
                      }
                      className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
                    >
                      Start Consultation
                    </button>
                  )}
                  {snapshot.activeEntry.consultationStatus === 'in_consultation' && (
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(() =>
                          completeConsultation(snapshot.activeEntry!.id),
                        )
                      }
                      className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                    >
                      Complete Consultation
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-6 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  No patient is currently called or in consultation.
                </p>
                <button
                  type="button"
                  disabled={
                    !snapshot.queue.isDoctorAvailable ||
                    snapshot.queue.status !== 'open' ||
                    snapshot.eligibleWaiting.length === 0
                  }
                  onClick={() =>
                    void runAction(() => callNextPatient(snapshot.queue.id))
                  }
                  className="px-6 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
                >
                  Call Next Patient
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 text-center pt-2">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Waiting</p>
                <p className="text-xl font-bold text-slate-900">
                  {snapshot.summary.eligibleWaitingCount}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Completed</p>
                <p className="text-xl font-bold text-slate-900">
                  {snapshot.summary.completedCount}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="text-xs text-slate-500">No-shows</p>
                <p className="text-xl font-bold text-slate-900">
                  {snapshot.summary.noShowCount}
                </p>
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900 mb-3">
              Next Eligible Patients
            </h3>
            {snapshot.eligibleWaiting.length === 0 ? (
              <p className="text-sm text-slate-500">Queue is currently empty.</p>
            ) : (
              <ul className="divide-y divide-slate-200">
                {snapshot.eligibleWaiting.slice(0, 8).map((entry) => (
                  <li key={entry.id} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-900">
                      #{entry.queuePosition} {entry.tokenCode}
                    </span>
                    <span className="text-slate-600">
                      {entry.patientDisplayName}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
