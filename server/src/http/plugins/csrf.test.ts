import { describe, expect, it } from 'vitest';
import { isTrustedRequestOrigin } from './csrf.ts';

const ALLOWED = ['https://chess.example'];
const check = (method: string, origin?: string, secFetchSite?: string) =>
  isTrustedRequestOrigin({ method, origin, secFetchSite }, ALLOWED);

describe('isTrustedRequestOrigin', () => {
  it('lets safe methods through whatever the origin', () => {
    expect(check('GET', 'https://evil.example')).toBe(true);
    expect(check('options', 'https://evil.example')).toBe(true);
  });

  it('requires an allowed Origin on unsafe methods', () => {
    expect(check('POST', 'https://chess.example')).toBe(true);
    expect(check('DELETE', 'https://evil.example')).toBe(false);
    expect(check('POST', 'null')).toBe(false);
    expect(check('POST', 'https://chess.example.evil.example')).toBe(false);
  });

  it('falls back to Fetch Metadata without Origin', () => {
    expect(check('POST', undefined, 'same-origin')).toBe(true);
    expect(check('POST', undefined, 'none')).toBe(true);
    expect(check('POST', undefined, 'same-site')).toBe(false);
    expect(check('POST', undefined, 'cross-site')).toBe(false);
  });

  it('accepts non-browser clients (no Origin, no Fetch Metadata)', () => {
    expect(check('POST')).toBe(true);
  });
});
