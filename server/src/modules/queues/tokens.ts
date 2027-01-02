import crypto from 'node:crypto';

const PATIENT_TOKEN_BYTES = 32;

export function generatePatientAccessToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = crypto.randomBytes(PATIENT_TOKEN_BYTES).toString('base64url');
  return {
    rawToken,
    tokenHash: hashPatientAccessToken(rawToken),
  };
}

export function hashPatientAccessToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function formatTokenCode(prefix: string, tokenNumber: number): string {
  const padded = String(tokenNumber).padStart(3, '0');
  return `${prefix.toUpperCase()}${padded}`;
}

export function getClinicLocalDate(timezone = 'Asia/Kolkata', now = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}
