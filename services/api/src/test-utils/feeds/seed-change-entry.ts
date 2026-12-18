import type { LiveWriter } from '../start-live-writer.ts';

interface ChangeEntryRow {
  batch: number;
  messages: readonly unknown[];
}

// Adds one change log row through a live writer, as the host's own write after a commit.
export function seedChangeEntry(
  writer: Pick<LiveWriter, 'run'>,
  entry: ChangeEntryRow,
): Promise<void> {
  const changes = JSON.stringify(entry.messages).replaceAll("'", "''");

  return writer.run(
    `insert into change_log (batch, changes) values (${entry.batch}, '${changes}')`,
  );
}
