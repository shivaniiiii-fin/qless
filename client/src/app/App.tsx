import { useCallback, useEffect, useState } from 'react';
import { Layout } from '../components/Layout';
import { LoginView } from '../features/auth/LoginView';
import { HomeView } from '../features/home/HomeView';
import { fetchHealth } from '../services/health';
import { fetchCurrentUser, logoutStaff } from '../services/auth';
import { ApiError } from '../lib/api';
import type { HealthResponse, StaffUser } from '../types';

export function App() {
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
        // Unauthenticated or unreachable API leaves the user signed out.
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
    }
  }

  return (
    <Layout user={user} onLogout={handleLogout}>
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
    </Layout>
  );
}
