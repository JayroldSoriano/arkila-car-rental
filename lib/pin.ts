import 'server-only';
import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

export function hashPin(pin: string, salt = randomBytes(12).toString('hex')): { pinSalt: string; pinHash: string } {
  return { pinSalt: salt, pinHash: scryptSync(pin, salt, 32).toString('hex') };
}

export function checkPin(pin: string, salt: string, hash: string): boolean {
  const a = scryptSync(pin, salt, 32);
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
