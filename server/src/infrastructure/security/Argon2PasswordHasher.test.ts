import { describe, expect, it } from 'vitest';
import { ARGON2_OPTIONS, Argon2PasswordHasher } from './Argon2PasswordHasher.ts';

describe('Argon2PasswordHasher', () => {
  it('uses argon2id with the OWASP parameters by default', async () => {
    const hash = await new Argon2PasswordHasher().hash('correct horse battery');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(ARGON2_OPTIONS.memoryCost).toBe(19_456);
  });

  it('verifies the right password only, and salts every hash', async () => {
    const hasher = new Argon2PasswordHasher({ memoryCost: 1024 });
    const a = await hasher.hash('pa55word-long');
    const b = await hasher.hash('pa55word-long');
    expect(a).not.toBe(b);
    expect(await hasher.verify(a, 'pa55word-long')).toBe(true);
    expect(await hasher.verify(a, 'pa55word-lonG')).toBe(false);
  });

  it('reads a malformed stored hash as a failed verification', async () => {
    expect(await new Argon2PasswordHasher().verify('not-a-phc-string', 'x')).toBe(false);
  });
});
