import { parseFactEnvelope } from '../facts/parse-fact-envelope.ts';
import type { FactEnvelope } from '../types.ts';

// Checks the JSON a log would store, so a field that JSON drops, such as a function, cannot leave
// a stored record that fails the envelope parse on read.
export function parseStoredBody(fact: FactEnvelope<unknown>): string | null {
  let body: string | undefined;

  try {
    body = JSON.stringify(fact);
  } catch {
    return null;
  }

  // JSON.stringify returns undefined, not a string, when a toJSON gives back undefined.
  if (body === undefined) {
    return null;
  }

  const json: unknown = JSON.parse(body);

  return parseFactEnvelope(json).ok ? body : null;
}
