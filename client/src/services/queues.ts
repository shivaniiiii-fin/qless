import { apiRequest } from '../lib/api';
import type {
  ClinicDoctor,
  DailyQueue,
  PatientStatusViewData,
  PublicClinicInfo,
  QueueEntry,
  QueueEvent,
  QueueSnapshot,
  QueueStatus,
  RegistrationResponse,
} from '../types';

export async function listClinicDoctors(): Promise<ClinicDoctor[]> {
  const data = await apiRequest<{ doctors: ClinicDoctor[] }>('/api/v1/doctors');
  return data.doctors;
}

export async function listDailyQueues(date?: string): Promise<DailyQueue[]> {
  const query = date ? `?date=${encodeURIComponent(date)}` : '';
  const data = await apiRequest<{ queues: DailyQueue[] }>(`/api/v1/queues${query}`);
  return data.queues;
}

export function openDailyQueue(params: {
  doctorId: string;
  tokenPrefix?: string;
  queueDate?: string;
}): Promise<{ queue: DailyQueue; created: boolean }> {
  return apiRequest('/api/v1/queues', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function fetchQueueSnapshot(queueId: string): Promise<QueueSnapshot> {
  return apiRequest<QueueSnapshot>(`/api/v1/queues/${queueId}`);
}

export function updateQueueStatus(
  queueId: string,
  status: QueueStatus,
  reason?: string,
): Promise<{ queue: DailyQueue }> {
  return apiRequest(`/api/v1/queues/${queueId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, reason }),
  });
}

export function updateDoctorAvailability(
  queueId: string,
  isDoctorAvailable: boolean,
  reason?: string,
): Promise<{ queue: DailyQueue }> {
  return apiRequest(`/api/v1/queues/${queueId}/doctor-availability`, {
    method: 'PATCH',
    body: JSON.stringify({ isDoctorAvailable, reason }),
  });
}

export function registerWalkIn(
  queueId: string,
  payload: {
    patientDisplayName: string;
    patientPhone?: string | null;
    paymentConfirmed?: boolean;
    paymentNote?: string | null;
    idempotencyKey?: string;
  },
): Promise<RegistrationResponse> {
  return apiRequest(`/api/v1/queues/${queueId}/walk-ins`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function callNextPatient(queueId: string): Promise<{ entry: QueueEntry }> {
  return apiRequest(`/api/v1/queues/${queueId}/call-next`, { method: 'POST' });
}

export async function fetchQueueEvents(queueId: string): Promise<QueueEvent[]> {
  const data = await apiRequest<{ events: QueueEvent[] }>(
    `/api/v1/queues/${queueId}/events`,
  );
  return data.events;
}

export function confirmArrival(
  entryId: string,
  reason?: string,
): Promise<{ entry: QueueEntry }> {
  return apiRequest(`/api/v1/queue-entries/${entryId}/confirm-arrival`, {
    method: 'POST',
    body: JSON.stringify(reason ? { reason } : {}),
  });
}

export function confirmPayment(
  entryId: string,
  note?: string,
): Promise<{ entry: QueueEntry }> {
  return apiRequest(`/api/v1/queue-entries/${entryId}/confirm-payment`, {
    method: 'POST',
    body: JSON.stringify(note ? { note } : {}),
  });
}

export function startConsultation(entryId: string): Promise<{ entry: QueueEntry }> {
  return apiRequest(`/api/v1/queue-entries/${entryId}/start-consultation`, {
    method: 'POST',
  });
}

export function completeConsultation(
  entryId: string,
): Promise<{ entry: QueueEntry }> {
  return apiRequest(`/api/v1/queue-entries/${entryId}/complete-consultation`, {
    method: 'POST',
  });
}

export function cancelEntry(
  entryId: string,
  reason?: string,
): Promise<{ entry: QueueEntry }> {
  return apiRequest(`/api/v1/queue-entries/${entryId}/cancel`, {
    method: 'POST',
    body: JSON.stringify(reason ? { reason } : {}),
  });
}

export function markNoShow(
  entryId: string,
  reason?: string,
): Promise<{ entry: QueueEntry }> {
  return apiRequest(`/api/v1/queue-entries/${entryId}/no-show`, {
    method: 'POST',
    body: JSON.stringify(reason ? { reason } : {}),
  });
}

export function overrideEntry(
  entryId: string,
  payload: { priorityOrder?: number; consultationStatus?: string; reason: string },
): Promise<{ entry: QueueEntry }> {
  return apiRequest(`/api/v1/queue-entries/${entryId}/override`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function correctEntryTimestamp(
  entryId: string,
  payload: {
    field: 'eligibleAt' | 'calledAt' | 'consultationStartedAt' | 'consultationCompletedAt';
    correctedAt: string;
    reason: string;
  },
): Promise<{ entry: QueueEntry }> {
  return apiRequest(`/api/v1/queue-entries/${entryId}/correct-timestamp`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchPublicClinicInfo(clinicSlug: string): Promise<PublicClinicInfo> {
  return apiRequest<PublicClinicInfo>(
    `/api/v1/public/clinics/${encodeURIComponent(clinicSlug)}`,
  );
}

export function registerQrWalkIn(
  clinicSlug: string,
  payload: {
    doctorId: string;
    patientDisplayName: string;
    patientPhone?: string | null;
    idempotencyKey?: string;
  },
): Promise<{
  tokenCode: string;
  clinicName: string;
  doctorName: string;
  eligibilityStatus: string;
  paymentStatus: string;
  statusMessage: string;
  paymentNotice: string;
  patientAccessToken: string | null;
  statusPath: string | null;
  replayed: boolean;
}> {
  return apiRequest(
    `/api/v1/public/clinics/${encodeURIComponent(clinicSlug)}/qr-register`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function fetchPatientStatus(
  accessToken: string,
): Promise<PatientStatusViewData> {
  return apiRequest<PatientStatusViewData>(
    `/api/v1/public/patient-status/${encodeURIComponent(accessToken)}`,
  );
}
