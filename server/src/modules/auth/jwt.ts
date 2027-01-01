import jwt, { type SignOptions } from 'jsonwebtoken';
import type { StaffRole, TokenPayload } from './auth.types.js';
import { unauthorizedError } from '../../utils/errors.js';

const TOKEN_ISSUER = 'qless-server';
const TOKEN_AUDIENCE = 'qless-staff';
const VALID_ROLES = new Set<StaffRole>(['admin', 'doctor', 'receptionist']);

export function signAuthToken(
  payload: TokenPayload,
  secret: string,
  expiresIn: string,
): string {
  if (!secret || secret.length < 16) {
    throw new Error('JWT signing secret is missing or too short');
  }
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: expiresIn as SignOptions['expiresIn'],
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
  };
  return jwt.sign(
    {
      clinicId: payload.clinicId,
      doctorId: payload.doctorId,
      role: payload.role,
      email: payload.email,
    },
    secret,
    {
      ...options,
      subject: payload.sub,
    },
  );
}

export function verifyAuthToken(token: string, secret: string): TokenPayload {
  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });

    if (typeof decoded !== 'object' || decoded === null) {
      throw unauthorizedError('Invalid authentication token');
    }

    const { sub, clinicId, doctorId, role, email } = decoded as Record<
      string,
      unknown
    >;

    if (
      typeof sub !== 'string' ||
      typeof clinicId !== 'string' ||
      typeof email !== 'string' ||
      typeof role !== 'string' ||
      !VALID_ROLES.has(role as StaffRole) ||
      (doctorId !== null && doctorId !== undefined && typeof doctorId !== 'string')
    ) {
      throw unauthorizedError('Invalid authentication token claims');
    }

    return {
      sub,
      clinicId,
      doctorId: typeof doctorId === 'string' ? doctorId : null,
      role: role as StaffRole,
      email,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AppError') {
      throw err;
    }
    throw unauthorizedError('Invalid or expired authentication token');
  }
}
