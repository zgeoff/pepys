import { expect, test } from 'bun:test';
import { ledgerSource } from '@pepys/ledger-plugin';
import journey from '@pepys/ledger-plugin/ledger-journey.json' with { type: 'json' };
import invariant from 'tiny-invariant';
import { parseAppliedFacts } from './parse-applied-facts.ts';
import type { AppliedFact } from './types.ts';

// The Rust e2e lane runs the journey's records through the compiled ledger module and expects its
// rows and links. Two renames share one time, a posted entry arrives twice, and the times hold
// fractions of three lengths.
test('it holds the records that ingest stores for the facts of the ledger journey', () => {
  const posted = {
    type: 'ledger.entry.posted',
    event: 'evt-2',
    entity: 'ledger:account:a',
    at: '2026-11-01T09:30:00.5Z',
    payload: { entry: 'e-1', amount: 5, rate: 2, memo: 'Rope', details: { till: 'north' } },
  } as const;

  const firstBatch: AppliedFact<typeof ledgerSource>[] = [
    {
      type: 'ledger.account.opened',
      event: 'evt-1',
      entity: 'ledger:account:a',
      at: '2026-11-01T09:00:00Z',
      payload: { name: 'Alpha' },
    },
    posted,
    {
      type: 'ledger.account.opened',
      event: 'evt-3',
      entity: 'ledger:account:b',
      at: '2026-11-01T09:00:00Z',
      payload: { name: 'Beta' },
    },
    {
      type: 'ledger.account.renamed',
      event: 'evt-5',
      entity: 'ledger:account:a',
      at: '2026-11-01T10:00:00Z',
      payload: { name: 'Alpha trust' },
    },
    {
      type: 'ledger.account.renamed',
      event: 'evt-4',
      entity: 'ledger:account:a',
      at: '2026-11-01T10:00:00Z',
      payload: { name: 'Alpha fund' },
    },
  ];

  const secondBatch: AppliedFact<typeof ledgerSource>[] = [
    posted,
    {
      type: 'ledger.entry.posted',
      event: 'evt-6',
      entity: 'ledger:account:b',
      at: '2026-11-01T09:30:00.25Z',
      payload: { entry: 'e-2', amount: 7, rate: 1.25, memo: 'Sail', details: {} },
    },
    {
      type: 'ledger.account.closed',
      event: 'evt-7',
      entity: 'ledger:account:b',
      at: '2026-11-01T11:00:00.123Z',
      payload: {},
    },
  ];

  const first = parseAppliedFacts(ledgerSource, firstBatch, undefined);
  const second = parseAppliedFacts(ledgerSource, secondBatch, undefined);

  invariant(first.ok && second.ok, 'a fact of the ledger journey failed to parse');

  const records = [...first.value, ...second.value].map((fact) => ({
    stream: fact.stream,
    body: JSON.stringify(fact.envelope),
  }));

  expect(records).toStrictEqual(journey.records);
});
