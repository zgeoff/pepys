import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from '@tursodatabase/database';
import { startLiveWriter } from '../start-live-writer.ts';
import { seedVesselName } from './seed-vessel-name.ts';

async function setupTest() {
  const stack = new AsyncDisposableStack();

  onTestFinished(() => stack.disposeAsync());

  const directory = await mkdtemp(join(tmpdir(), 'vessel-name-'));

  stack.defer(() => rm(directory, { recursive: true, force: true }));

  const writer = await startLiveWriter(join(directory, 'consumer.db'), stack);

  await writer.run(
    "create table harbour_vessel (name text); insert into harbour_vessel values ('Tern')",
  );

  return { stack, writer, path: join(directory, 'consumer.db') };
}

test('it renames the vessels through the writer, and keeps a quote in the name', async () => {
  const ctx = await setupTest();

  await seedVesselName(ctx.writer, "Tern's Wake");

  const reader = await connect(ctx.path, { readonly: true, experimental: ['multiprocess_wal'] });

  ctx.stack.defer(() => reader.close());

  const rows: unknown = await reader.all('select name from harbour_vessel');

  expect(rows).toStrictEqual([{ name: "Tern's Wake" }]);
});
