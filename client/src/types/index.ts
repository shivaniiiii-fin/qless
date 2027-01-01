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
