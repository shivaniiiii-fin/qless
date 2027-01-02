import { useCallback, useEffect, useState } from 'react';
import { Layout } from '../components/Layout';
import { LoginView } from '../features/auth/LoginView';
import { HomeView } from '../features/home/HomeView';
import { ReceptionistDashboard } from '../features/receptionist/ReceptionistDashboard';
import { DoctorDashboard } from '../features/doctor/DoctorDashboard';
import { QrRegistrationView } from '../features/patient/QrRegistrationView';
import { PatientStatusView } from '../features/patient/PatientStatusView';
import { fetchHealth } from '../services/health';
import { fetchCurrentUser, logoutStaff } from '../services/auth';
import { ApiError } from '../lib/api';
import type { HealthResponse, StaffUser } from '../types';

function usePathname() {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
      setPathname(to);
    }
  }, []);

  return { pathname, navigate };
}

export function App() {
  const { pathname, navigate } = usePathname();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [isLoadingHealth, setIsLoadingHealth] = useState(true);
  const [user, setUser] = useState<StaffUser | null>(null);

  const loadHealth = useCallback(async () => {
    setIsLoadingHealth(true);
    setHealthError(null);
    try {
      const data = await fetchHealth();
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setHealthError(
        err instanceof Error
          ? err.message
          : 'Could not reach the backend health endpoint.',
      );
    } finally {
      setIsLoadingHealth(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((currentUser) => {
        if (active) {
          setUser(currentUser);
        }
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          return;
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    try {
      await logoutStaff();
    } finally {
      setUser(null);
      navigate('/');
    }
  }

  const qrMatch = pathname.match(/^\/qr\/([^/]+)$/);
  const statusMatch = pathname.match(/^\/status\/([^/]+)$/);

  function renderContent() {
    if (qrMatch) {
      return (
        <QrRegistrationView
          clinicSlug={decodeURIComponent(qrMatch[1])}
          onRegistered={(accessToken) =>
            navigate(`/status/${encodeURIComponent(accessToken)}`)
          }
        />
      );
    }

    if (statusMatch) {
      return (
        <PatientStatusView
          initialToken={decodeURIComponent(statusMatch[1])}
        />
      );
    }

    if (pathname === '/status') {
      return <PatientStatusView />;
    }

    if (pathname === '/reception') {
      if (!user) {
        return (
          <div className="max-w-md mx-auto">
            <LoginView onSuccess={(signedInUser) => setUser(signedInUser)} />
          </div>
        );
      }
      return <ReceptionistDashboard />;
    }

    if (pathname === '/doctor') {
      if (!user) {
        return (
          <div className="max-w-md mx-auto">
            <LoginView onSuccess={(signedInUser) => setUser(signedInUser)} />
          </div>
        );
      }
      return <DoctorDashboard />;
    }

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className={user ? 'lg:col-span-3' : 'lg:col-span-2'}>
            <HomeView
              health={health}
              healthError={healthError}
              isLoadingHealth={isLoadingHealth}
              onRetryHealth={() => void loadHealth()}
              user={user}
            />
          </div>

          {!user && (
            <div className="lg:col-span-1">
              <LoginView onSuccess={(signedInUser) => setUser(signedInUser)} />
            </div>
          )}
        </div>

        <nav
          aria-label="Qless workspaces"
          className="flex flex-wrap gap-3 pt-2"
        >
          {user && (user.role === 'admin' || user.role === 'receptionist') && (
            <button
              type="button"
              onClick={() => navigate('/reception')}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Open Receptionist Desk
            </button>
          )}
          {user && (user.role === 'doctor' || user.role === 'admin') && (
            <button
              type="button"
              onClick={() => navigate('/doctor')}
              className="px-4 py-2 text-sm font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
            >
              Open Doctor Console
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/status')}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
          >
            Check Patient Token Status
          </button>
        </nav>
      </div>
    );
  }

  return (
    <Layout user={user} onLogout={handleLogout}>
      {renderContent()}
    </Layout>
  );
}
