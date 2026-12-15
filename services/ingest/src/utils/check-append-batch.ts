import { appendLimits, parseStoredBody, toMeteredBytes } from '@pepys/kit';
import type { FactEnvelope, Result } from '@pepys/kit';

export type AppendBatchProblem =
  | { reason: 'too-large' }
  | { reason: 'invalid-envelope'; index: number };

// Checks what an append needs before it reaches a stream, so every adapter refuses what s2-lite
// refuses. An empty batch, or one over the record limit, is too large; then each fact must parse as
// an envelope; then the batch must fit the byte limit. Returns the stored bodies, in order.
export function checkAppendBatch(
  facts: readonly FactEnvelope<unknown>[],
): Result<readonly string[], AppendBatchProblem> {
  if (facts.length === 0 || facts.length > appendLimits.records) {
    return { ok: false, failure: { reason: 'too-large' } };
  }

  const bodies: string[] = [];

  for (const [index, fact] of facts.entries()) {
    const body = parseStoredBody(fact);

    if (body === null) {
      return { ok: false, failure: { reason: 'invalid-envelope', index } };
    }

    bodies.push(body);
  }

  const meteredBytes = bodies.reduce((sum, body) => sum + toMeteredBytes(body), 0);

  return meteredBytes > appendLimits.meteredBytes
    ? { ok: false, failure: { reason: 'too-large' } }
    : { ok: true, value: bodies };
}
