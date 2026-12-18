import { FEED_OFFSET_DIGITS } from './constants.ts';

// An offset is the batch of the last entry a reader has, padded so that offsets sort as text.
export function formatOffset(batch: number): string {
  return String(batch).padStart(FEED_OFFSET_DIGITS, '0');
}
