// The limits of one s2-lite append. A record meters as its stored body in UTF-8 bytes plus 8, and
// pepys records have no headers.
export const appendLimits = { records: 1000, meteredBytes: 1_048_576 } as const;
const recordOverheadBytes = 8;

// The metered size of a stored body.
export function toMeteredBytes(body: string): number {
  return Buffer.byteLength(body, 'utf8') + recordOverheadBytes;
}
