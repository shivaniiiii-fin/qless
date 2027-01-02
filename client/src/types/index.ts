export type StaffRole = 'admin' | 'doctor' | 'receptionist';

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  timestamp: string;
  database: {
    configured: boolean;
    connected: boolean;
  };
}

export interface StaffUser {
  id: string;
  clinicId: string;
  doctorId: string | null;
  email: string;
  fullName: string;
  role: StaffRole;
  isActive: boolean;
}

export type QueueStatus = 'open' | 'paused' | 'closed';
export type ArrivalStatus = 'not_arrived' | 'arrived' | 'expired';
export type PaymentStatus = 'not_required' | 'pending' | 'confirmed';
export type EligibilityStatus = 'pending' | 'eligible' | 'removed';
export type ConsultationStatus =
  | 'waiting'
  | 'called'
  | 'in_consultation'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export interface ClinicDoctor {
  doctorId: string;
  clinicId: string;
  fullName: string;
  specialty: string | null;
  departmentId: string | null;
  defaultConsultDurationMinutes: number;
  consultationFeeDisplay: number | null;
  roomLabel: string | null;
  isAcceptingQueue: boolean;
  isActive: boolean;
}

export interface DailyQueue {
  id: string;
  clinicId: string;
  doctorId: string;
  queueDate: string;
  tokenPrefix: string;
  lastTokenNumber: number;
  status: QueueStatus;
  isDoctorAvailable: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QueueEntry {
  id: string;
  queueId: string;
  clinicId: string;
  doctorId: string;
  tokenNumber: number;
  tokenCode: string;
  source: 'walk_in' | 'qr_walk_in';
  patientDisplayName: string;
  patientPhone: string | null;
  arrivalStatus: ArrivalStatus;
  paymentStatus: PaymentStatus;
  eligibilityStatus: EligibilityStatus;
  consultationStatus: ConsultationStatus;
  priorityOrder: number;
  eligibleAt: string | null;
  calledAt: string | null;
  consultationStartedAt: string | null;
  consultationCompletedAt: string | null;
  endedAt: string | null;
  isMlReliable: boolean;
  createdAt: string;
  updatedAt: string;
  queuePosition?: number | null;
  eligiblePeopleAhead?: number | null;
  estimatedWaitMinutes?: number | null;
  isOverdue?: boolean;
}

export interface QueueEvent {
  id: string;
  clinicId: string;
  queueId: string;
  queueEntryId: string | null;
  actorUserId: string | null;
  actorType: 'staff' | 'patient_qr' | 'system';
  eventType: string;
  previousState: Record<string, unknown> | null;
  newState: Record<string, unknown> | null;
  reason: string | null;
  isMlReliable: boolean;
  recordedAt: string;
}

export interface QueueSnapshot {
  queue: DailyQueue;
  doctor: {
    doctorId: string;
    fullName: string;
    specialty: string | null;
    departmentId: string | null;
    departmentName: string | null;
    roomLabel: string | null;
    defaultConsultDurationMinutes: number;
    consultationFeeDisplay: number | null;
  };
  clinicPolicy: {
    requirePaymentConfirmWalkin: boolean;
    paymentNotice: string;
  };
  activeEntry: QueueEntry | null;
  eligibleWaiting: QueueEntry[];
  pendingConfirmation: QueueEntry[];
  endedEntries: QueueEntry[];
  overdueAlerts: QueueEntry[];
  summary: {
    eligibleWaitingCount: number;
    pendingConfirmationCount: number;
    completedCount: number;
    cancelledCount: number;
    noShowCount: number;
  };
  estimateSource: 'deterministic_baseline';
  snapshotAt: string;
}

export interface WaitEstimate {
  estimatedWaitMinutes: number;
  estimateSource: 'deterministic_baseline';
  disclaimer: string;
  computedAt: string;
}

export interface PublicClinicInfo {
  clinic: {
    name: string;
    slug: string;
    facilityType: 'clinic' | 'hospital';
    address: string | null;
    requirePaymentConfirmWalkin: boolean;
    paymentNotice: string;
  };
  date: string;
  openQueues: Array<{
    queueId: string;
    doctorId: string;
    doctorName: string;
    specialty: string | null;
    departmentName: string | null;
    roomLabel: string | null;
    consultationFeeDisplay: number | null;
    isDoctorAvailable: boolean;
    tokenPrefix: string;
  }>;
}

export interface PatientStatusViewData {
  tokenCode: string;
  clinicName: string;
  doctorName: string;
  departmentName: string | null;
  roomLabel: string | null;
  source: 'walk_in' | 'qr_walk_in';
  arrivalStatus: ArrivalStatus;
  paymentStatus: PaymentStatus;
  eligibilityStatus: EligibilityStatus;
  consultationStatus: ConsultationStatus;
  queuePosition: number | null;
  eligiblePeopleAhead: number | null;
  waitEstimate: WaitEstimate | null;
  statusMessage: string;
  paymentNotice: string;
  lastUpdatedAt: string;
  checkedAt: string;
}

export interface RegistrationResponse {
  entry?: QueueEntry;
  tokenCode?: string;
  patientAccessToken: string | null;
  statusPath: string | null;
  replayed: boolean;
  paymentNotice: string;
}
