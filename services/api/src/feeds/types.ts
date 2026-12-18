import type { Clock } from '@zgeoff/std';

// What the feed routes need from the process that serves them.
export interface FeedRuntime {
  clock: Clock;

  // aborts when the server stops, so a live read ends with it
  stopped: AbortSignal;
}

// One row of a consumer's change log: a batch number and the JSON list of messages the host stored
// for it.
export interface FeedEntry {
  batch: number;
  changes: string;
}

// The size of a change log row's list of messages, which is known before the row is read.
export interface FeedEntrySize {
  batch: number;
  size: number;
}

export type FeedStart = { kind: 'start' } | { kind: 'now' } | { kind: 'at'; batch: number };

// A read of one stream. `closed` means its version is no longer current. `from` is the batch the
// entries follow, and `tail` is the newest batch.
export type FeedPage =
  | { kind: 'closed' }
  | { kind: 'open'; from: number; tail: number; entries: readonly FeedEntry[] };

export interface FeedQuery {
  start: FeedStart;
  live: boolean;
  cursor: string | null;
}
