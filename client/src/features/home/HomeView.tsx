import { Activity, AlertCircle, Building2, CheckCircle2 } from 'lucide-react';
import type { HealthResponse, StaffUser } from '../../types';

interface HomeViewProps {
  health: HealthResponse | null;
  healthError: string | null;
  isLoadingHealth: boolean;
  onRetryHealth: () => void;
  user: StaffUser | null;
}

export function HomeView({
  health,
  healthError,
  isLoadingHealth,
  onRetryHealth,
  user,
}: HomeViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Real-time clinic queue management
        </h1>
        <p className="mt-2 text-slate-600 max-w-2xl">
          Qless manages daily walk-in clinic queues with transaction-safe token
          allocation, in-clinic QR self-registration, separate arrival and
          payment confirmation, audited consultation updates, and deterministic
          waiting-time estimates. Real-time Socket.IO updates, remote joining,
          and ML prediction begin on Days 3–4.
        </p>
      </div>

      <section
        aria-labelledby="system-status-heading"
        className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm"
      >
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-teal-700" aria-hidden="true" />
            <h2
              id="system-status-heading"
              className="text-lg font-semibold text-slate-900"
            >
              System Health
            </h2>
          </div>
          <button
            type="button"
            onClick={onRetryHealth}
            className="text-sm font-medium text-teal-700 hover:text-teal-800 focus:outline-none focus:underline"
          >
            Refresh
          </button>
        </div>

        {isLoadingHealth && (
          <p className="text-sm text-slate-500">Checking backend status...</p>
        )}

        {!isLoadingHealth && healthError && (
          <div
            role="status"
            className="flex items-start gap-2.5 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3.5"
          >
            <AlertCircle
              className="w-4 h-4 mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="font-medium">Backend status unavailable</p>
              <p className="text-amber-800 mt-0.5">{healthError}</p>
            </div>
          </div>
        )}

        {!isLoadingHealth && health && (
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-200 p-3.5 bg-slate-50">
              <dt className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                API Server
              </dt>
              <dd className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <CheckCircle2
                  className="w-4 h-4 text-emerald-600"
                  aria-hidden="true"
                />
                {health.status === 'ok' ? 'Healthy' : 'Degraded'}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 bg-slate-50">
              <dt className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                PostgreSQL
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {health.database.connected
                  ? 'Connected'
                  : health.database.configured
                    ? 'Configured (unreachable)'
                    : 'Not configured yet'}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 bg-slate-50">
              <dt className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                API Version
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {health.version}
              </dd>
            </div>
          </dl>
        )}
      </section>

      {user && (
        <section
          aria-labelledby="session-overview-heading"
          className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm"
        >
          <div className="flex items-center gap-2 mb-3">
            <Building2 className="w-5 h-5 text-teal-700" aria-hidden="true" />
            <h2
              id="session-overview-heading"
              className="text-lg font-semibold text-slate-900"
            >
              Authenticated Session
            </h2>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-slate-500">Staff member</dt>
              <dd className="font-medium text-slate-900">{user.fullName}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Assigned role</dt>
              <dd className="font-medium text-slate-900 capitalize">
                {user.role}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Email</dt>
              <dd className="font-medium text-slate-900">{user.email}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Scoped clinic ID</dt>
              <dd className="font-mono text-xs text-slate-800 break-all">
                {user.clinicId}
              </dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}
