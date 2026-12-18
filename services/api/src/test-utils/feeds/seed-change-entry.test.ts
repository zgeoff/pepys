import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from '@tursodatabase/database';
import { startLiveWriter } from '../start-live-writer.ts';
import { seedChangeEntry } from './seed-change-entry.ts';

async function setupTest() {
  const stack = new AsyncDisposableStack();

  onTestFinished(() => stack.disposeAsync());

  const directory = await mkdtemp(join(tmpdir(), 'change-entry-'));

  stack.defer(() => rm(directory, { recursive: true, force: true }));

  const writer = await startLiveWriter(join(directory, 'consumer.db'), stack);

  await writer.run('create table change_log (batch integer primary key, changes text not null)');

  return { stack, writer, path: join(directory, 'consumer.db') };
}

test('it adds a change log row of the messages, and keeps a quote in them', async () => {
  const ctx = await setupTest();

  await seedChangeEntry(ctx.writer, { batch: 4, messages: [{ name: "Tern's Wake" }] });

  const reader = await connect(ctx.path, { readonly: true, experimental: ['multiprocess_wal'] });

  ctx.stack.defer(() => reader.close());

  const rows: unknown = await reader.all('select batch, changes from change_log');

  expect(rows).toStrictEqual([{ batch: 4, changes: '[{"name":"Tern\'s Wake"}]' }]);
});
