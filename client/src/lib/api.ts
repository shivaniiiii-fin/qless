const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
    // Send HttpOnly session cookies without storing tokens in localStorage.
    credentials: 'include',
  });

  if (!response.ok) {
    let message = 'Request failed';
    let code = 'REQUEST_FAILED';

    try {
      const errorBody = (await response.json()) as {
        error?: { message?: string; code?: string };
      };
      if (errorBody.error?.message) {
        message = errorBody.error.message;
      }
      if (errorBody.error?.code) {
        code = errorBody.error.code;
      }
    } catch {
      // Keep safe generic fallback message when error body is not JSON.
    }

    throw new ApiError(message, response.status, code);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
