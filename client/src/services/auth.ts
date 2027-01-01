import { apiRequest } from '../lib/api';
import type { StaffUser } from '../types';

interface AuthSessionResponse {
  user: StaffUser;
}

export async function loginStaff(
  email: string,
  password: string,
): Promise<StaffUser> {
  const data = await apiRequest<AuthSessionResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return data.user;
}

export async function fetchCurrentUser(): Promise<StaffUser> {
  const data = await apiRequest<AuthSessionResponse>('/api/v1/auth/me');
  return data.user;
}

export async function logoutStaff(): Promise<void> {
  await apiRequest<void>('/api/v1/auth/logout', { method: 'POST' });
}
