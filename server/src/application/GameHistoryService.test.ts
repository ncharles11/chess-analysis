import { describe, expect, it } from 'vitest';
import { AppError } from '../domain/errors.ts';
import { decodeCursor, encodeCursor } from './GameHistoryService.ts';

describe('history cursor', () => {
  it('round-trips', () => {
    const cursor = {
      createdAt: new Date('2026-12-02T10:11:12.345Z'),
      id: '0f8fad5b-d9cb-469f-a165-70867728950e',
    };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each([
    '',
    'not-base64-!!',
    Buffer.from('2026-12-02|not-a-uuid').toString('base64url'),
    Buffer.from('nope|0f8fad5b-d9cb-469f-a165-70867728950e').toString('base64url'),
    Buffer.from('2026-12-02T00:00:00Z|0f8fad5b-d9cb-469f-a165-70867728950e|x').toString(
      'base64url',
    ),
  ])('rejects %j', (raw) => {
    expect(() => decodeCursor(raw)).toThrow(AppError);
  });
});
