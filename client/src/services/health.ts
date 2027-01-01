import { apiRequest } from '../lib/api';
import type { HealthResponse } from '../types';

export function fetchHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/api/v1/health');
}
