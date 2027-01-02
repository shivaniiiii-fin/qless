import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Clock, RefreshCw, Ticket } from 'lucide-react';
import { fetchPatientStatus } from '../../services/queues';
import type { PatientStatusViewData } from '../../types';

interface PatientStatusViewProps {
  initialToken?: string;
}

export function PatientStatusView({ initialToken = '' }: PatientStatusViewProps) {
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [activeToken, setActiveToken] = useState(initialToken);
  const [status, setStatus] = useState<PatientStatusViewData | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(initialToken));
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async (token: string) => {
    if (!token.trim()) {
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchPatientStatus(token.trim());
      setStatus(data);
    } catch (err) {
      setStatus(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load status for this token.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeToken) {
      void loadStatus(activeToken);
    }
  }, [activeToken, loadStatus]);

  function handleLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActiveToken(tokenInput.trim());
  }

  return (
    <div className="max-w-lg mx-auto space-y-5">
      {!initialToken && (
        <form
          onSubmit={handleLookup}
          className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3"
        >
          <h1 className="text-lg font-bold text-slate-900">Check Your Token Status</h1>
          <p className="text-xs text-slate-600">
            Paste your private Qless status link token provided at registration.
          </p>
          <div className="flex gap-2">
            <label htmlFor="status-token-input" className="sr-only">
              Private access token
            </label>
            <input
              id="status-token-input"
              type="text"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste access token"
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Check
            </button>
          </div>
        </form>
      )}

      {isLoading && (
        <p className="text-sm text-slate-600 text-center">Checking latest queue status...</p>
      )}

      {error && (
        <div role="alert" className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-xl p-4">
          {error}
        </div>
      )}

      {status && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                {status.clinicName}
              </p>
              <h1 className="text-lg font-bold text-slate-900 mt-0.5">
                {status.doctorName}
              </h1>
              {(status.departmentName || status.roomLabel) && (
                <p className="text-xs text-slate-600">
                  {[status.departmentName, status.roomLabel]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadStatus(activeToken)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-100"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Refresh
            </button>
          </div>

          <div className="rounded-xl bg-teal-50 border border-teal-200 p-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-800 inline-flex items-center gap-1.5">
              <Ticket className="w-4 h-4" aria-hidden="true" />
              Your Qless Token
            </p>
            <p className="text-4xl font-bold text-slate-900 mt-1">
              {status.tokenCode}
            </p>
            <p className="text-sm font-medium text-teal-900 mt-2 capitalize">
              Status: {status.consultationStatus.replace(/_/g, ' ')} ·{' '}
              {status.eligibilityStatus === 'eligible'
                ? 'Confirmed in queue'
                : status.eligibilityStatus === 'pending'
                  ? 'Pending reception confirmation'
                  : 'Closed'}
            </p>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">
            {status.statusMessage}
          </p>

          {status.eligibilityStatus === 'eligible' &&
            status.consultationStatus === 'waiting' && (
              <dl className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <dt className="text-xs text-slate-500">Eligible ahead</dt>
                  <dd className="text-2xl font-bold text-slate-900 mt-0.5">
                    {status.eligiblePeopleAhead ?? 0}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <dt className="text-xs text-slate-500">Estimated wait</dt>
                  <dd className="text-2xl font-bold text-slate-900 mt-0.5">
                    ~{status.waitEstimate?.estimatedWaitMinutes ?? 0} min
                  </dd>
                </div>
              </dl>
            )}

          {status.waitEstimate && (
            <p className="text-xs text-slate-600 flex items-start gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-slate-500" aria-hidden="true" />
              <span>
                {status.waitEstimate.disclaimer} (Deterministic estimate based on configured duration.)
              </span>
            </p>
          )}

          <div className="text-xs text-slate-500 border-t border-slate-200 pt-3 space-y-1">
            <p>{status.paymentNotice}</p>
            <p>
              Last checked: {new Date(status.checkedAt).toLocaleTimeString()} · Refresh anytime for the latest status.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
