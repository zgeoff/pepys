import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { definePlugin } from '@pepys/kit';
import type { EntityID } from '@pepys/kit';
import { ledgerAccountConsumer, ledgerPlugin, ledgerSource } from '@pepys/ledger-plugin';
import journey from '@pepys/ledger-plugin/ledger-journey.json' with { type: 'json' };
import { toTagged } from '@zgeoff/std';
import {
  notebookCountQuery,
  notebookNoteConsumer,
  notebookPlugin,
  notebookPurgeQuery,
  notebookSource,
} from '../test-utils/notebook/notebook-plugin.ts';
import { createTestStore } from './create-test-store.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'pepys-test-store-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return {
    writeEntry: async (name: string, text: string): Promise<URL> => {
      const path = join(directory, `${name}.ts`);

      await Bun.write(path, text);

      return pathToFileURL(path);
    },
  };
}

test('it writes the rows and links that a scope consumer returns', async () => {
  await using store = await createTestStore({ plugins: [ledgerPlugin] });

  await store.apply(ledgerSource, [
    {
      type: 'ledger.account.opened',
      event: 'evt-1',
      entity: 'ledger:account:harbour',
      at: '2026-11-01T09:00:00.000Z',
      payload: { name: 'Harbour fund' },
    },
    {
      type: 'ledger.entry.posted',
      event: 'evt-2',
      entity: 'ledger:account:harbour',
      at: '2026-11-01T09:05:00.000Z',
      payload: { entry: 'e-1', amount: 40, rate: 1.5, memo: 'Rope', details: { till: 'north' } },
    },
  ]);

  const accounts = await store.readRows('ledger_account');
  const entries = await store.readRows('ledger_entry');
  const links = await store.readLinks();

  expect({ accounts, entries, links }).toStrictEqual({
    accounts: [
      {
        id: 'ledger:account:harbour',
        name: 'Harbour fund',
        balance: 40,
        is_closed: false,
        opened_at: '2026-11-01T09:00:00.000Z',
        updated_at: '2026-11-01T09:05:00.000Z',
      },
    ],
    entries: [
      {
        id: 'ledger:entry:e-1',
        account_id: 'ledger:account:harbour',
        amount: 40,
        rate: 1.5,
        memo: 'Rope',
        details: { till: 'north' },
        posted_at: '2026-11-01T09:05:00.000Z',
      },
    ],
    links: [
      {
        type: 'entry_of',
        from_id: toTagged<EntityID>('ledger:entry:e-1'),
        to_id: toTagged<EntityID>('ledger:account:harbour'),
        scope: toTagged<EntityID>('ledger:account:harbour'),
        origin: 'ledger_account',
        confidence: 1,
        evidence: 'event:ledger:evt-2',
      },
    ],
  });
});

test('it keeps the facts of each of two applies that run at once', async () => {
  await using store = await createTestStore({ plugins: [ledgerPlugin] });

  await Promise.all([
    store.apply(ledgerSource, [
      {
        type: 'ledger.account.opened',
        event: 'evt-1',
        entity: 'ledger:account:quay',
        at: '2026-11-02T08:00:00.000Z',
        payload: { name: 'Quay fund' },
      },
    ]),
    store.apply(ledgerSource, [
      {
        type: 'ledger.entry.posted',
        event: 'evt-2',
        entity: 'ledger:account:quay',
        at: '2026-11-02T08:10:00.000Z',
        payload: { entry: 'e-9', amount: 12, rate: 1, memo: 'Tar', details: {} },
      },
    ]),
  ]);

  const accounts = await store.readRows('ledger_account');

  expect(accounts).toStrictEqual([
    {
      id: 'ledger:account:quay',
      name: 'Quay fund',
      balance: 12,
      is_closed: false,
      opened_at: '2026-11-02T08:00:00.000Z',
      updated_at: '2026-11-02T08:10:00.000Z',
    },
  ]);
});

test('it rejects only the refused one of two applies that run at once', async () => {
  const ctx = await setupTest();

  const entry = await ctx.writeEntry(
    'refuse-blank',
    `export function applyFact(factJSON: string): string {
  const fact = JSON.parse(factJSON);
  const row = { id: fact.entity, text: fact.payload.text, count: 1, issuer: 'quay' };

  return JSON.stringify([{ upsert: { notebook_note: fact.payload.text === '' ? { id: fact.entity } : row } }]);
}
`,
  );

  const plugin = definePlugin({
    name: 'notebook',
    sources: [notebookSource],
    consumers: [{ ...notebookNoteConsumer, entry }],
  });

  await using store = await createTestStore({ plugins: [plugin] });

  const origin = { issuer: 'https://issuer.example', subject: 'w' };

  const [refused, kept] = await Promise.allSettled([
    store.apply(notebookSource, [
      {
        type: 'notebook.note.written',
        event: 'n-1',
        entity: 'notebook:note:blank',
        at: '2026-11-02T08:00:00.000Z',
        payload: { text: '', origin },
      },
    ]),
    store.apply(notebookSource, [
      {
        type: 'notebook.note.written',
        event: 'n-2',
        entity: 'notebook:note:buoy',
        at: '2026-11-02T08:01:00.000Z',
        payload: { text: 'Paint the buoy', origin },
      },
    ]),
  ]);

  expect({ refused: refused.status, kept: kept.status }).toStrictEqual({
    refused: 'rejected',
    kept: 'fulfilled',
  });

  const notes = await store.readRows('notebook_note');

  expect(notes).toStrictEqual([
    { id: 'notebook:note:buoy', text: 'Paint the buoy', count: 1, issuer: 'quay' },
  ]);
});

test('it refuses a batch with a fact ID that the envelope parser refuses, and stores nothing', async () => {
  await using store = await createTestStore({ plugins: [ledgerPlugin] });

  const applied = store.apply(ledgerSource, [
    {
      type: 'ledger.account.opened',
      event: 'evt-1',
      entity: 'ledger:account:harbour',
      at: '2026-11-01T09:00:00.000Z',
      payload: { name: 'Harbour fund' },
    },
    {
      type: 'ledger.account.renamed',
      event: 'evt\n2',
      entity: 'ledger:account:harbour',
      at: '2026-11-01T09:01:00.000Z',
      payload: { name: 'Quay fund' },
    },
  ]);

  await expect(applied).rejects.toMatchObject({
    failure: { kind: 'refused-facts', reason: expect.stringContaining('not a fact ID') },
  });

  const accounts = await store.readRows('ledger_account');

  expect(accounts).toStrictEqual([]);
});

test('it refuses a link of a kind that the link type does not allow, as the host does', async () => {
  const ctx = await setupTest();

  const entry = await ctx.writeEntry(
    'wrong-kind',
    `export function applyScope(scope: string): string {
  return JSON.stringify([
    { link: { type: 'entry_of', from: 'ledger:entry:e-1', to: 'ledger:entry:e-2', confidence: 1, evidence: 'event:ledger:evt-1' } },
  ]);
}
`,
  );

  const plugin = definePlugin({
    name: 'ledger',
    sources: [ledgerSource],
    consumers: [{ ...ledgerAccountConsumer, entry }],
  });

  await using store = await createTestStore({ plugins: [plugin] });

  const applied = store.apply(ledgerSource, [
    {
      type: 'ledger.account.opened',
      event: 'evt-1',
      entity: 'ledger:account:harbour',
      at: '2026-11-01T09:00:00.000Z',
      payload: { name: 'Harbour fund' },
    },
  ]);

  await expect(applied).rejects.toMatchObject({
    failure: {
      kind: 'bad-link',
      problem: {
        kind: 'wrong-kind',
        end: 'to',
        id: 'ledger:entry:e-2',
        allowed: ['ledger:account'],
      },
    },
  });

  const links = await store.readLinks();

  expect(links).toStrictEqual([]);
});

test('it copies the sender into the payload of each fact as its origin', async () => {
  await using store = await createTestStore({ plugins: [notebookPlugin] });

  await store.apply(
    notebookSource,
    [
      {
        type: 'notebook.note.written',
        event: 'n-1',
        entity: 'notebook:note:shoals',
        at: '2026-11-01T09:00:00.000Z',
        payload: { text: 'Chart the shoals' },
      },
    ],
    { sender: { issuer: 'https://issuer.example', subject: 'worker-7' } },
  );

  const notes = await store.readRows('notebook_note');

  expect(notes).toStrictEqual([
    {
      id: 'notebook:note:shoals',
      text: 'Chart the shoals',
      count: 1,
      issuer: 'https://issuer.example',
    },
  ]);
});

test('it serves a fact-mode consumer the rows that earlier facts of the batch wrote', async () => {
  await using store = await createTestStore({ plugins: [notebookPlugin] });

  await store.apply(notebookSource, [
    {
      type: 'notebook.note.written',
      event: 'n-1',
      entity: 'notebook:note:shoals',
      at: '2026-11-01T09:00:00.000Z',
      payload: {
        text: 'Chart the shoals',
        origin: { issuer: 'https://issuer.example', subject: 'worker-7' },
      },
    },
    {
      type: 'notebook.note.written',
      event: 'n-2',
      entity: 'notebook:note:shoals',
      at: '2026-11-01T09:01:00.000Z',
      payload: {
        text: 'Chart the reef',
        origin: { issuer: 'https://issuer.example', subject: 'worker-7' },
      },
    },
  ]);

  const notes = await store.readRows('notebook_note');

  expect(notes).toStrictEqual([
    {
      id: 'notebook:note:shoals',
      text: 'Chart the reef',
      count: 2,
      issuer: 'https://issuer.example',
    },
  ]);
});

test('it skips a fact whose ID a fact-mode consumer applied before', async () => {
  await using store = await createTestStore({ plugins: [notebookPlugin] });

  const fact = {
    type: 'notebook.note.written',
    event: 'n-1',
    entity: 'notebook:note:shoals',
    at: '2026-11-01T09:00:00.000Z',
    payload: {
      text: 'Chart the shoals',
      origin: { issuer: 'https://issuer.example', subject: 'worker-7' },
    },
  } as const;

  await store.apply(notebookSource, [fact, fact]);
  await store.apply(notebookSource, [fact]);

  const notes = await store.readRows('notebook_note');

  expect(notes).toStrictEqual([
    {
      id: 'notebook:note:shoals',
      text: 'Chart the shoals',
      count: 1,
      issuer: 'https://issuer.example',
    },
  ]);
});

test('it removes the row whose key a fact-mode consumer deletes', async () => {
  const ctx = await setupTest();

  const entry = await ctx.writeEntry(
    'delete-note',
    `export function applyFact(factJSON: string): string {
  return JSON.stringify([{ delete: { notebook_note: { id: 'notebook:note:reef' } } }]);
}
`,
  );

  const plugin = definePlugin({
    name: 'notebook',
    sources: [notebookSource],
    consumers: [{ ...notebookNoteConsumer, entry }],
  });

  await using store = await createTestStore({ plugins: [plugin] });

  await store.writeRows(notebookNoteConsumer, 'notebook_note', [
    {
      id: toTagged<EntityID>('notebook:note:reef'),
      text: 'Mark the reef',
      count: 4,
      issuer: 'https://issuer.example',
    },
  ]);

  await store.apply(notebookSource, [
    {
      type: 'notebook.note.written',
      event: 'n-1',
      entity: 'notebook:note:reef',
      at: '2026-11-01T09:00:00.000Z',
      payload: {
        text: 'Drop the reef',
        origin: { issuer: 'https://issuer.example', subject: 'w' },
      },
    },
  ]);

  const notes = await store.readRows('notebook_note');

  expect(notes).toStrictEqual([]);
});

test.each([
  {
    row: 'a column outside the key',
    key: "{ id: 'notebook:note:reef', text: 'Mark the reef' }",
    reason: 'text is not a key column',
  },
  { row: 'no key column', key: '{}', reason: 'the key column id is absent' },
  { row: 'a key value of the wrong kind', key: '{ id: 7 }', reason: 'the column id holds 7' },
])('it refuses a delete with $row and removes nothing, as the host does', async (row) => {
  const ctx = await setupTest();

  const entry = await ctx.writeEntry(
    'bad-delete',
    `export function applyFact(factJSON: string): string {
  return JSON.stringify([{ delete: { notebook_note: ${row.key} } }]);
}
`,
  );

  const plugin = definePlugin({
    name: 'notebook',
    sources: [notebookSource],
    consumers: [{ ...notebookNoteConsumer, entry }],
  });

  await using store = await createTestStore({ plugins: [plugin] });

  const kept = {
    id: toTagged<EntityID>('notebook:note:reef'),
    text: 'Mark the reef',
    count: 4,
    issuer: 'https://issuer.example',
  };

  await store.writeRows(notebookNoteConsumer, 'notebook_note', [kept]);

  const applied = store.apply(notebookSource, [
    {
      type: 'notebook.note.written',
      event: 'n-1',
      entity: 'notebook:note:reef',
      at: '2026-11-01T09:00:00.000Z',
      payload: {
        text: 'Drop the reef',
        origin: { issuer: 'https://issuer.example', subject: 'w' },
      },
    },
  ]);

  await expect(applied).rejects.toMatchObject({
    failure: { kind: 'bad-row', table: 'notebook_note', reason: row.reason },
  });

  const notes = await store.readRows('notebook_note');

  expect(notes).toStrictEqual([kept]);
});

test('it answers a query from rows written for the test', async () => {
  await using store = await createTestStore({ plugins: [notebookPlugin] });

  await store.writeRows(notebookNoteConsumer, 'notebook_note', [
    {
      id: toTagged<EntityID>('notebook:note:reef'),
      text: 'Mark the reef',
      count: 4,
      issuer: 'https://issuer.example',
    },
  ]);

  const answer = await store.query(notebookCountQuery, { id: 'notebook:note:reef' });

  expect(answer).toStrictEqual({ count: 4 });
});

test('it names every consumer with no current version and runs no work', async () => {
  await using store = await createTestStore({ plugins: [notebookPlugin, ledgerPlugin] });

  store.reader.markDown('notebook_note');
  store.reader.markDown('ledger_account');

  const result = await store.reader.withConsumers(
    [notebookNoteConsumer, ledgerAccountConsumer],
    () => Promise.resolve('ran'),
  );

  expect(result).toStrictEqual({
    ok: false,
    failure: { reason: 'no-current-version', consumers: ['notebook_note', 'ledger_account'] },
  });
});

test('it shows the rows of every entity view and every link in the two shared views', async () => {
  await using store = await createTestStore({ plugins: [ledgerPlugin] });

  await store.apply(ledgerSource, [
    {
      type: 'ledger.account.opened',
      event: 'evt-1',
      entity: 'ledger:account:harbour',
      at: '2026-11-01T09:00:00.000Z',
      payload: { name: 'Harbour fund' },
    },
    {
      type: 'ledger.entry.posted',
      event: 'evt-2',
      entity: 'ledger:account:harbour',
      at: '2026-11-01T09:05:00.000Z',
      payload: { entry: 'e-1', amount: 40, rate: 1, memo: 'Rope', details: {} },
    },
  ]);

  const result = await store.reader.withConsumers([ledgerAccountConsumer], async (db) => {
    const entities = await db.selectFrom('entity').selectAll().orderBy('id').execute();
    const links = await db.selectFrom('link_effective').select(['type', 'origin']).execute();

    return { entities, links };
  });

  expect(result).toStrictEqual({
    ok: true,
    value: {
      entities: [
        {
          id: toTagged<EntityID>('ledger:account:harbour'),
          kind: 'ledger:account',
          title: 'Harbour fund',
          url: null,
          actor: null,
          updated_at: '2026-11-01T09:05:00.000Z',
        },
        {
          id: toTagged<EntityID>('ledger:entry:e-1'),
          kind: 'ledger:entry',
          title: 'Rope',
          url: null,
          actor: null,
          updated_at: '2026-11-01T09:05:00.000Z',
        },
      ],
      links: [{ type: 'entry_of', origin: 'ledger_account' }],
    },
  });
});

test('it keeps nothing that a query handler changes', async () => {
  await using store = await createTestStore({ plugins: [notebookPlugin] });

  await store.writeRows(notebookNoteConsumer, 'notebook_note', [
    {
      id: toTagged<EntityID>('notebook:note:reef'),
      text: 'Mark the reef',
      count: 4,
      issuer: 'https://issuer.example',
    },
  ]);

  await store.query(notebookPurgeQuery, {});

  const notes = await store.readRows('notebook_note');

  expect(notes).toStrictEqual([
    {
      id: 'notebook:note:reef',
      text: 'Mark the reef',
      count: 4,
      issuer: 'https://issuer.example',
    },
  ]);
});

test('it refuses a deployment that the kit check refuses', async () => {
  const twice = definePlugin({ name: 'ledger', consumers: [ledgerAccountConsumer] });

  await expect(createTestStore({ plugins: [ledgerPlugin, twice] })).rejects.toThrow(
    /the deployment is invalid/u,
  );
});

// The Rust e2e lane runs the journey's records through the compiled ledger module and expects the
// same rows and links.
test('it holds the rows and links that the test store gives for the ledger journey', async () => {
  await using store = await createTestStore({ plugins: [ledgerPlugin] });

  const posted = {
    type: 'ledger.entry.posted',
    event: 'evt-2',
    entity: 'ledger:account:a',
    at: '2026-11-01T09:30:00.5Z',
    payload: { entry: 'e-1', amount: 5, rate: 2, memo: 'Rope', details: { till: 'north' } },
  } as const;

  await store.apply(ledgerSource, [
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
  ]);

  await store.apply(ledgerSource, [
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
  ]);

  const received: unknown = {
    rows: {
      ledger_account: await store.readRows('ledger_account'),
      ledger_entry: await store.readRows('ledger_entry'),
    },
    links: await store.readLinks(),
  };

  expect(received).toStrictEqual({ rows: journey.rows, links: journey.links });
});
