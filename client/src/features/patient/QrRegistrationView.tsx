import { type FormEvent, useEffect, useState } from 'react';
import { QrCode } from 'lucide-react';
import { fetchPublicClinicInfo, registerQrWalkIn } from '../../services/queues';
import type { PublicClinicInfo } from '../../types';

interface QrRegistrationViewProps {
  clinicSlug: string;
  onRegistered: (accessToken: string) => void;
}

export function QrRegistrationView({
  clinicSlug,
  onRegistered,
}: QrRegistrationViewProps) {
  const [info, setInfo] = useState<PublicClinicInfo | null>(null);
  const [doctorId, setDoctorId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);

    fetchPublicClinicInfo(clinicSlug)
      .then((data) => {
        if (!active) {
          return;
        }
        setInfo(data);
        if (data.openQueues.length > 0) {
          setDoctorId(data.openQueues[0].doctorId);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not load clinic queue information.',
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [clinicSlug]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!doctorId) {
      setError('Select a doctor queue.');
      return;
    }
    if (!patientName.trim()) {
      setError('Enter your name to join the walk-in queue.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const result = await registerQrWalkIn(clinicSlug, {
        doctorId,
        patientDisplayName: patientName.trim(),
        patientPhone: patientPhone.trim() || null,
      });
      if (result.patientAccessToken) {
        onRegistered(result.patientAccessToken);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete QR registration.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
      <div className="flex items-center gap-2.5">
        <QrCode className="w-6 h-6 text-teal-700" aria-hidden="true" />
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {info?.clinic.name ?? 'Walk-In Queue Registration'}
          </h1>
          <p className="text-xs text-slate-600">
            In-clinic QR self-registration — no account required.
          </p>
        </div>
      </div>

      {isLoading && (
        <p className="text-sm text-slate-600">Loading available doctors...</p>
      )}

      {error && (
        <div role="alert" className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {!isLoading && info && info.openQueues.length === 0 && (
        <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-4">
          No queues are currently open for walk-in QR registration. Please ask at the clinic reception desk.
        </p>
      )}

      {!isLoading && info && info.openQueues.length > 0 && (
        <>
          <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
            {info.clinic.paymentNotice}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="qr-doctor" className="block text-sm font-medium text-slate-700 mb-1">
                Doctor / Department
              </label>
              <select
                id="qr-doctor"
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {info.openQueues.map((q) => (
                  <option key={q.queueId} value={q.doctorId}>
                    {q.doctorName}
                    {q.departmentName ? ` — ${q.departmentName}` : ''}
                    {q.roomLabel ? ` (${q.roomLabel})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="qr-name" className="block text-sm font-medium text-slate-700 mb-1">
                Your name
              </label>
              <input
                id="qr-name"
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Enter your name"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="qr-phone" className="block text-sm font-medium text-slate-700 mb-1">
                Phone number (optional)
              </label>
              <input
                id="qr-phone"
                type="tel"
                value={patientPhone}
                onChange={(e) => setPatientPhone(e.target.value)}
                placeholder="Optional contact number"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
            >
              {isSubmitting ? 'Generating token...' : 'Get My Qless Token'}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
