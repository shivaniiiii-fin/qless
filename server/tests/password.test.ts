import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/modules/auth/password.js';

describe('password hashing', () => {
  it('hashes passwords securely and never stores plaintext', async () => {
    const plain = 'ClinicPass!2027';
    const hash = await hashPassword(plain, 4);

    expect(hash).not.toBe(plain);
    expect(hash.startsWith('$2')).toBe(true);
    expect(await verifyPassword(plain, hash)).toBe(true);
    expect(await verifyPassword('WrongPass!2027', hash)).toBe(false);
  });

  it('produces different salted hashes for the same password', async () => {
    const plain = 'IdenticalPass!2027';
    const first = await hashPassword(plain, 4);
    const second = await hashPassword(plain, 4);

    expect(first).not.toBe(second);
    expect(await verifyPassword(plain, first)).toBe(true);
    expect(await verifyPassword(plain, second)).toBe(true);
  });

  it('rejects passwords shorter than 8 characters', async () => {
    await expect(hashPassword('short', 4)).rejects.toThrow(/8 characters/);
  });
});
