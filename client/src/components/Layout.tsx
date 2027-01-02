import type { ReactNode } from 'react';
import { Clock, LogOut } from 'lucide-react';
import type { StaffUser } from '../types';

interface LayoutProps {
  user: StaffUser | null;
  onLogout: () => void;
  children: ReactNode;
}

export function Layout({ user, onLogout, children }: LayoutProps) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center">
              <Clock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <span className="text-lg font-semibold tracking-tight text-slate-900">
                Qless
              </span>
              <span className="ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                Day 2 Core Queue
              </span>
            </div>
          </div>

          {user && (
            <div className="flex items-center gap-3">
              <div className="hidden sm:block text-right">
                <p className="text-sm font-medium text-slate-900">
                  {user.fullName}
                </p>
                <p className="text-xs text-slate-500 capitalize">{user.role}</p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 text-xs text-slate-500">
          Consultation fee is payable directly at the clinic reception counter.
          Qless does not process online payments or store medical records.
        </div>
      </footer>
    </div>
  );
}
