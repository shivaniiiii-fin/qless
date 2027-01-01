import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { App } from '../src/app/App';

describe('App Day 1 shell', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders health status and staff sign-in form when unauthenticated', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/health')) {
        return new Response(
          JSON.stringify({
            status: 'ok',
            service: 'qless-server',
            version: '0.1.0',
            timestamp: '2027-01-01T00:00:00.000Z',
            database: { configured: false, connected: false },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(<App />);

    expect(
      screen.getByRole('heading', { name: /real-time clinic queue management/i }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Healthy')).toBeInTheDocument();
    });

    expect(screen.getByText('Not configured yet')).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
  });

  it('shows a clear fallback message when the backend health endpoint fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network down'));

    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByText(/backend status unavailable/i),
      ).toBeInTheDocument();
    });
  });
});
