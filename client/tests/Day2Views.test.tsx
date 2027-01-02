import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientStatusView } from '../src/features/patient/PatientStatusView';
import { DoctorDashboard } from '../src/features/doctor/DoctorDashboard';
import { ReceptionistDashboard } from '../src/features/receptionist/ReceptionistDashboard';

const MOCK_SNAPSHOT = {
  queue: {
    id: 'q-1',
    clinicId: 'c-1',
    doctorId: 'd-1',
    queueDate: '2027-01-02',
    tokenPrefix: 'A',
    lastTokenNumber: 2,
    status: 'open',
    isDoctorAvailable: true,
    createdAt: '2027-01-02T04:00:00.000Z',
    updatedAt: '2027-01-02T04:00:00.000Z',
  },
  doctor: {
    doctorId: 'd-1',
    fullName: 'Dr. Kavita Rao',
    specialty: 'General Medicine',
    departmentId: null,
    departmentName: 'OPD',
    roomLabel: 'Room 102',
    defaultConsultDurationMinutes: 10,
    consultationFeeDisplay: 500,
  },
  clinicPolicy: {
    requirePaymentConfirmWalkin: true,
    paymentNotice: 'Consultation fee is payable directly at the clinic reception counter.',
  },
  activeEntry: null,
  eligibleWaiting: [
    {
      id: 'e-1',
      queueId: 'q-1',
      clinicId: 'c-1',
      doctorId: 'd-1',
      tokenNumber: 1,
      tokenCode: 'A001',
      source: 'walk_in',
      patientDisplayName: 'Rohan Sharma',
      patientPhone: null,
      arrivalStatus: 'arrived',
      paymentStatus: 'confirmed',
      eligibilityStatus: 'eligible',
      consultationStatus: 'waiting',
      priorityOrder: 0,
      eligibleAt: '2027-01-02T04:05:00.000Z',
      calledAt: null,
      consultationStartedAt: null,
      consultationCompletedAt: null,
      endedAt: null,
      isMlReliable: true,
      createdAt: '2027-01-02T04:05:00.000Z',
      updatedAt: '2027-01-02T04:05:00.000Z',
      queuePosition: 1,
      eligiblePeopleAhead: 0,
      estimatedWaitMinutes: 0,
      isOverdue: false,
    },
  ],
  pendingConfirmation: [
    {
      id: 'e-2',
      queueId: 'q-1',
      clinicId: 'c-1',
      doctorId: 'd-1',
      tokenNumber: 2,
      tokenCode: 'A002',
      source: 'qr_walk_in',
      patientDisplayName: 'Asha Verma',
      patientPhone: null,
      arrivalStatus: 'arrived',
      paymentStatus: 'pending',
      eligibilityStatus: 'pending',
      consultationStatus: 'waiting',
      priorityOrder: 0,
      eligibleAt: null,
      calledAt: null,
      consultationStartedAt: null,
      consultationCompletedAt: null,
      endedAt: null,
      isMlReliable: true,
      createdAt: '2027-01-02T04:10:00.000Z',
      updatedAt: '2027-01-02T04:10:00.000Z',
      queuePosition: null,
      eligiblePeopleAhead: null,
      estimatedWaitMinutes: null,
      isOverdue: false,
    },
  ],
  endedEntries: [],
  overdueAlerts: [],
  summary: {
    eligibleWaitingCount: 1,
    pendingConfirmationCount: 1,
    completedCount: 0,
    cancelledCount: 0,
    noShowCount: 0,
  },
  estimateSource: 'deterministic_baseline',
  snapshotAt: '2027-01-02T04:15:00.000Z',
};

describe('Day 2 patient, receptionist, and doctor screens', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders patient token status with deterministic estimate disclaimer', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          tokenCode: 'A003',
          clinicName: 'Sunrise Clinic',
          doctorName: 'Dr. Kavita Rao',
          departmentName: 'OPD',
          roomLabel: 'Room 102',
          source: 'qr_walk_in',
          arrivalStatus: 'arrived',
          paymentStatus: 'not_required',
          eligibilityStatus: 'eligible',
          consultationStatus: 'waiting',
          queuePosition: 3,
          eligiblePeopleAhead: 2,
          waitEstimate: {
            estimatedWaitMinutes: 20,
            estimateSource: 'deterministic_baseline',
            disclaimer: 'This estimate may change as the queue progresses.',
            computedAt: '2027-01-02T04:15:00.000Z',
          },
          statusMessage: 'You are confirmed in the waiting queue.',
          paymentNotice: 'Consultation fee is payable directly at the clinic reception counter.',
          lastUpdatedAt: '2027-01-02T04:15:00.000Z',
          checkedAt: '2027-01-02T04:15:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<PatientStatusView initialToken={'a'.repeat(43)} />);

    await waitFor(() => {
      expect(screen.getByText('A003')).toBeInTheDocument();
    });
    expect(screen.getByText('~20 min')).toBeInTheDocument();
    expect(screen.getByText(/may change as the queue progresses/i)).toBeInTheDocument();
  });

  it('renders receptionist queue with separate pending confirmation controls', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/doctors')) {
        return new Response(
          JSON.stringify({ doctors: [MOCK_SNAPSHOT.doctor] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/queues')) {
        return new Response(
          JSON.stringify({ queues: [MOCK_SNAPSHOT.queue] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(MOCK_SNAPSHOT), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<ReceptionistDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/Receptionist Queue Desk/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/A001 — Rohan Sharma/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm Payment/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Issue Walk-In Token/i })).toBeInTheDocument();
  });

  it('renders doctor console with call-next action and eligible list', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/queues')) {
        return new Response(
          JSON.stringify({ queues: [MOCK_SNAPSHOT.queue] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(MOCK_SNAPSHOT), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<DoctorDashboard />);

    await waitFor(() => {
      expect(screen.getByText(/Doctor Queue Console/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Call Next Patient/i })).toBeInTheDocument();
    expect(screen.getByText(/Rohan Sharma/)).toBeInTheDocument();
  });

  it('shows a safe error message when a patient access token cannot be loaded', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: 'NOT_FOUND', message: 'Queue token not found' },
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<PatientStatusView initialToken={'z'.repeat(43)} />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Queue token not found/i);
    });
  });
});
