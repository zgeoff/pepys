import { expect, onTestFinished, test } from 'bun:test';
import { createStoreReader } from '@pepys/api';
import { ledgerAccountConsumer } from '@pepys/ledger-plugin';
import { githubWorkflowStatusConsumer } from '@pepys/source-github';
import invariant from 'tiny-invariant';
import { z } from 'zod';

// The setup appends the ledger journey and the workflow runs before `pepys up`, so a consumer file's
// change log holds the host's own batches of them.
function setupTest() {
  const storeDirectory = process.env['PEPYS_STORE_DIR'];
  const apiURL = process.env['PEPYS_E2E_API_URL'];

  invariant(
    storeDirectory !== undefined && apiURL !== undefined,
    'run the e2e lane with bun run test:e2e, which preloads apps/cli/e2e/start-stack.ts',
  );

  const store = createStoreReader({ storeDirectory });

  onTestFinished(() => store.close());

  const message = z.object({
    type: z.string(),
    key: z.string(),
    value: z.unknown().optional(),
    headers: z.object({ operation: z.enum(['insert', 'update', 'delete']) }),
  });

  // Reads the feed from the start and applies each message of the table, as a reader that builds its
  // own copy does.
  const readFeedCopy = async <Row>(consumer: string, table: string, row: z.ZodType<Row>) => {
    const answer = await fetch(`${apiURL}/feeds/${consumer}?offset=-1`);
    const body: unknown = await answer.json();

    const messages = z.array(message).parse(body);

    const copy = new Map<string, Row>();

    for (const entry of messages.filter((candidate) => candidate.type === table)) {
      if (entry.headers.operation === 'delete') {
        copy.delete(entry.key);
      } else {
        copy.set(entry.key, row.parse(entry.value));
      }
    }

    return {
      status: answer.status,
      upToDate: answer.headers.get('stream-up-to-date'),
      copy: [...copy.values()],
    };
  };

  return {
    readFeedCopy,
    readAccounts: () =>
      store.withConsumers([ledgerAccountConsumer], (db) =>
        db.selectFrom('ledger_account').select(['id', 'name', 'balance']).orderBy('id').execute(),
      ),
    readWorkflowStatuses: () =>
      store.withConsumers([githubWorkflowStatusConsumer], (db) =>
        db.selectFrom('github_workflow_status').selectAll().orderBy('id').execute(),
      ),
  };
}

test('it serves a change log whose messages rebuild the ledger account rows', async () => {
  const ctx = setupTest();
  const account = z.object({ id: z.string(), name: z.string().nullable(), balance: z.number() });

  const feed = await ctx.readFeedCopy('ledger_account', 'ledger_account', account);
  const accounts = await ctx.readAccounts();

  expect({
    status: feed.status,
    upToDate: feed.upToDate,
    copy: feed.copy.toSorted((first, second) => first.id.localeCompare(second.id)),
  }).toStrictEqual({
    status: 200,
    upToDate: 'true',
    copy: accounts.ok
      ? accounts.value.map((row) => ({ id: String(row.id), name: row.name, balance: row.balance }))
      : [],
  });
});

test('it serves the workflow status of the default branch through its change log', async () => {
  const ctx = setupTest();

  const status = z.object({
    id: z.string(),
    state: z.string(),
    run_number: z.number(),
    last_passing_sha: z.string().nullable(),
    failing_since: z.string().nullable(),
  });

  const feed = await ctx.readFeedCopy('github_workflow_status', 'github_workflow_status', status);
  const rows = await ctx.readWorkflowStatuses();

  expect(feed.copy).toStrictEqual([
    {
      id: 'github:workflow_status:902:push:.github/workflows/main.yml',
      state: 'failing',
      run_number: 26,
      last_passing_sha: `${'d'.repeat(38)}19`,
      failing_since: '2026-10-04T09:09:00Z',
    },
  ]);

  const stored = rows.ok ? rows.value.map((row) => status.parse(row)) : [];

  expect(stored).toStrictEqual(feed.copy);
});
