import { err, ok } from './result.js';
import type { Result } from './result.js';

export interface InvalidEmail {
  kind: 'InvalidEmail';
  reason: 'Empty' | 'TooLong' | 'Malformed';
}

const MAX_LENGTH = 254;

function isStructurallyValid(value: string): boolean {
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@')) return false;
  const domain = value.slice(at + 1);
  if (/\s/.test(value)) return false;
  return domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.');
}

export class Email {
  private constructor(readonly value: string) {}

  static create(raw: string): Result<Email, InvalidEmail> {
    const value = raw.trim().toLowerCase();
    if (value.length === 0) return err({ kind: 'InvalidEmail', reason: 'Empty' });
    if (value.length > MAX_LENGTH) return err({ kind: 'InvalidEmail', reason: 'TooLong' });
    if (!isStructurallyValid(value)) return err({ kind: 'InvalidEmail', reason: 'Malformed' });
    return ok(new Email(value));
  }

  equals(other: Email): boolean {
    return this.value === other.value;
  }
}
