import { expect, onTestFinished, test } from 'bun:test';
import { createStoreReader } from '@pepys/api';
import { ledgerAccountConsumer } from '@pepys/ledger-plugin';
import invariant from 'tiny-invariant';
import { z } from 'zod';

// The setup appends the ledger journey before `pepys up`, so the consumer file's change log holds
// the host's own batches of it.
function setupTest() {
  const storeDirectory = process.env['PEPYS_STORE_DIR'];
  const apiURL = process.env['PEPYS_E2E_API_URL'];

  invariant(
    storeDirectory !== undefined && apiURL !== undefined,
    'run the e2e lane with bun run test:e2e, which preloads apps/cli/e2e/start-stack.ts',
  );

  const store = createStoreReader({ storeDirectory });

  onTestFinished(() => store.close());

  return {
    feedURL: `${apiURL}/feeds/ledger_account`,
    readAccounts: () =>
      store.withConsumers([ledgerAccountConsumer], (db) =>
        db.selectFrom('ledger_account').select(['id', 'name', 'balance']).orderBy('id').execute(),
      ),
  };
}

test('it serves a change log whose messages rebuild the ledger account rows', async () => {
  const ctx = setupTest();

  const answer = await fetch(`${ctx.feedURL}?offset=-1`);
  const body: unknown = await answer.json();

  const account = z.object({ id: z.string(), name: z.string().nullable(), balance: z.number() });

  const message = z.object({
    type: z.string(),
    key: z.string(),
    value: z.unknown().optional(),
    headers: z.object({ operation: z.enum(['insert', 'update', 'delete']) }),
  });

  const messages = z.array(message).parse(body);

  const copy = new Map<string, z.infer<typeof account>>();

  for (const entry of messages.filter((candidate) => candidate.type === 'ledger_account')) {
    if (entry.headers.operation === 'delete') {
      copy.delete(entry.key);
    } else {
      copy.set(entry.key, account.parse(entry.value));
    }
  }

  const accounts = await ctx.readAccounts();

  expect({
    status: answer.status,
    upToDate: answer.headers.get('stream-up-to-date'),
    copy: [...copy.values()].toSorted((first, second) => first.id.localeCompare(second.id)),
  }).toStrictEqual({
    status: 200,
    upToDate: 'true',
    copy: accounts.ok
      ? accounts.value.map((row) => ({ id: String(row.id), name: row.name, balance: row.balance }))
      : [],
  });
});
