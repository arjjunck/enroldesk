import { BadRequestException } from '@nestjs/common';
import { decodeCursor, encodeCursor } from './cursor';

describe('cursor codec', () => {
  const cursor = {
    createdAt: '2026-01-02T03:04:05.678Z',
    id: '11111111-2222-3333-4444-555555555555',
  };

  it('round-trips a cursor through encode/decode', () => {
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it('produces an opaque (non-plaintext) token', () => {
    const token = encodeCursor(cursor);
    expect(token).not.toContain(cursor.id);
    expect(token).not.toContain('|');
  });

  it('rejects a token with no separator', () => {
    const bad = Buffer.from('no-separator-here', 'utf8').toString('base64url');
    expect(() => decodeCursor(bad)).toThrow(BadRequestException);
  });

  it('rejects a token missing the id half', () => {
    const bad = Buffer.from('2026-01-02T03:04:05.678Z|', 'utf8').toString(
      'base64url',
    );
    expect(() => decodeCursor(bad)).toThrow(BadRequestException);
  });
});
