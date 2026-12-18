// The host commits a change log entry, and a live read finds it on its next check.
export const FEED_POLL_MS = 1000;

// A quiet live read sends a control event this often, so a reader can tell a quiet feed from a dead
// one.
export const FEED_KEEP_ALIVE_MS = 15_000;

// A live read ends after this long, and the reader reconnects from the offset it reached.
export const FEED_CONNECTION_MS = 300_000;

// One response, or one chunk of a live read, holds at most this many entries and about this many
// bytes of them, and always at least one entry.
export const FEED_PAGE_ENTRIES = 100;
export const FEED_PAGE_BYTES = 262_144;
export const FEED_OFFSET_DIGITS = 16;
