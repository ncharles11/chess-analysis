import { hash, verify, type Algorithm, type Options } from '@node-rs/argon2';
import type { PasswordHasher } from '../../application/ports.ts';

/**
 * `Algorithm` is an ambient const enum, which isolated modules cannot read: use its value.
 * A test asserts the produced PHC string starts with `$argon2id$`.
 */
const ARGON2ID = 2 satisfies Algorithm;

/** OWASP Password Storage Cheat Sheet (2025): argon2id, m = 19 MiB, t = 2, p = 1. */
export const ARGON2_OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export class Argon2PasswordHasher implements PasswordHasher {
  private readonly options: Options;

  /** Tests may lower the memory cost; production always uses ARGON2_OPTIONS. */
  constructor(options: { memoryCost?: number } = {}) {
    // `Algorithm` is a const enum, unreadable under isolatedModules: ARGON2ID is its checked
    // numeric value (`satisfies Algorithm` above), so the assignment is safe.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment
    this.options = { ...ARGON2_OPTIONS, ...options };
  }

  hash(password: string): Promise<string> {
    return hash(password, this.options);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      // A malformed stored hash must read as "wrong password", never as a 500 with details.
      return false;
    }
  }
}
