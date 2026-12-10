import { BadRequestException } from '@nestjs/common';

/**
 * Opaque keyset-pagination cursor.
 *
 * We page by (created_at DESC, id DESC). The cursor carries the sort key of the
 * last row the client has already seen, so the next page is "everything strictly
 * older than this". It is base64url-encoded so clients treat it as an opaque
 * token rather than something to construct or reason about themselves.
 */
export interface Cursor {
  createdAt: string; // ISO timestamp
  id: string; // uuid
}

const SEP = '|';

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(`${cursor.createdAt}${SEP}${cursor.id}`, 'utf8').toString(
    'base64url',
  );
}

export function decodeCursor(raw: string): Cursor {
  // Buffer.from(..., 'base64url') never throws — it silently ignores invalid
  // characters — so a malformed token is caught by the separator/empty checks
  // below rather than a try/catch.
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const sep = decoded.indexOf(SEP);
  if (sep === -1) {
    throw new BadRequestException('Invalid cursor');
  }
  const createdAt = decoded.slice(0, sep);
  const id = decoded.slice(sep + 1);
  if (!createdAt || !id) {
    throw new BadRequestException('Invalid cursor');
  }
  return { createdAt, id };
}
