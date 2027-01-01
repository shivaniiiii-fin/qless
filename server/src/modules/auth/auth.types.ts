export type StaffRole = 'admin' | 'doctor' | 'receptionist';

export interface SafeStaffUser {
  id: string;
  clinicId: string;
  doctorId: string | null;
  email: string;
  fullName: string;
  role: StaffRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffUserRecord extends SafeStaffUser {
  passwordHash: string;
}

export interface AuthContext {
  userId: string;
  clinicId: string;
  doctorId: string | null;
  role: StaffRole;
  email: string;
}

export interface TokenPayload {
  sub: string;
  clinicId: string;
  doctorId: string | null;
  role: StaffRole;
  email: string;
}
