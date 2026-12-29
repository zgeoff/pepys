import { dlopen } from 'bun:ffi';
import { closeSync, openSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { platform } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { ConsumerDeclaration, ConsumersDB, StoreReader } from '@pepys/kit';
import { createTursoDialect } from '@pepys/store-turso';
import { connect } from '@tursodatabase/database';
import type { Database } from '@tursodatabase/database';
import { Kysely } from 'kysely';
import { createActor } from 'xstate';
import type { Actor } from 'xstate';
import { buildSharedViewsPlugin } from './build-shared-views-plugin.ts';
import { pickAttachedFiles } from './pick-attached-files.ts';
import type { AttachedFile, CurrentFile } from './pick-attached-files.ts';
import { storeFileMachine } from './store-file-machine.ts';

interface StoreReaderOptions {
  storeDirectory: string;
}

type OpenedFile = { ok: true; database: Database } | { ok: false; error: unknown };

// One open read-only handle on a consumer file. Turso 0.8.3 refuses to attach a file that the
// host holds open with its multi-process WAL, unless this process holds a handle of its own.
interface FileKeeper {
  consumer: string;
  path: string;
  opened: Promise<OpenedFile>;
  lifecycle: Actor<typeof storeFileMachine>;
}

// The Turso adapter of the store reader port. Each call opens one connection on an empty
// in-memory database, attaches the current file of each consumer read-only under the consumer's
// name, and runs the work in one transaction, which holds one snapshot of each file.
export function createStoreReader(options: StoreReaderOptions): StoreReader {
  const current = new Map<string, FileKeeper>();
  const unclosed = new Set<FileKeeper>();

  // The current file leaves the map when it retires, so the next call opens the path again.
  const retireKeeper = (keeper: FileKeeper): void => {
    if (current.get(keeper.consumer) === keeper) {
      current.delete(keeper.consumer);
    }

    keeper.lifecycle.send({ type: 'retire' });
  };

  const holdKeeper = (file: AttachedFile): FileKeeper => {
    const held = current.get(file.consumer.name);

    if (held?.path === file.path) {
      held.lifecycle.send({ type: 'hold' });

      return held;
    }

    const keeper: FileKeeper = {
      consumer: file.consumer.name,
      path: file.path,
      opened: openFile(file.path),
      lifecycle: createActor(storeFileMachine).start(),
    };

    keeper.lifecycle.send({ type: 'hold' });
    current.set(file.consumer.name, keeper);
    unclosed.add(keeper);

    // the host swapped the version: the old file closes once its last call ends
    if (held !== undefined) {
      retireKeeper(held);
    }

    return keeper;
  };

  // Close the last handle before the call releases its shared directory lock.
  const releaseKeepers = async (held: readonly FileKeeper[]): Promise<void> => {
    for (const keeper of held) {
      keeper.lifecycle.send({ type: 'release' });

      if (keeper.lifecycle.getSnapshot().context.readers === 0) {
        retireKeeper(keeper);
      }
    }

    const idle = [...unclosed].filter((keeper) =>
      keeper.lifecycle.getSnapshot().matches('retiredIdle'),
    );

    await Promise.all(idle.map((keeper) => closeKeeper(keeper)));
  };

  // A file that fails to open retires, and closes once the calls that hold it end.
  const readOpenedFiles = async (held: readonly FileKeeper[]): Promise<void> => {
    const opened = await Promise.all(
      held.map(async (keeper) => ({ keeper, file: await keeper.opened })),
    );

    const errors = opened.flatMap((entry) => {
      if (entry.file.ok) {
        return [];
      }

      retireKeeper(entry.keeper);

      return [entry.file.error];
    });

    if (errors.length > 0) {
      throw errors[0];
    }
  };

  // The file leaves the set before its database closes, so two sweeps never close it twice.
  const closeKeeper = async (keeper: FileKeeper): Promise<void> => {
    keeper.lifecycle.send({ type: 'close' });
    unclosed.delete(keeper);

    const file = await keeper.opened;

    // a file that failed to open has nothing to close, and its call already threw the error
    if (file.ok) {
      await file.database.close();
    }
  };

  return {
    withConsumers: async (consumers, work, callOptions) => {
      using locks = new DisposableStack();

      // every file resolves before anything opens, so a swap during the call changes nothing
      const [required, optional] = await Promise.all([
        readCurrentFiles(locks, options.storeDirectory, consumers),
        readCurrentFiles(locks, options.storeDirectory, callOptions?.whenCurrent ?? []),
      ]);

      const plan = pickAttachedFiles(required, optional);

      if (plan.kind === 'missing') {
        return { ok: false, failure: { reason: 'no-current-version', consumers: plan.consumers } };
      }

      const held = plan.files.map((file) => holdKeeper(file));

      try {
        await readOpenedFiles(held);

        const connection = await connect(':memory:', { experimental: ['attach'] });

        const db = new Kysely<ConsumersDB<typeof consumers>>({
          dialect: createTursoDialect({ database: () => Promise.resolve(connection) }),
        });

        try {
          for (const file of plan.files) {
            await connection.exec(formatAttachStatement(file));
          }

          const call = {
            attached: Object.fromEntries(
              plan.files.map((file): [string, { version: string }] => [
                file.consumer.name,
                { version: basename(dirname(file.path)) },
              ]),
            ),
            skipped: plan.skipped,
          };

          const views = buildSharedViewsPlugin(plan.files.map((file) => file.consumer));

          // A failed write ends Turso's transaction itself, and Kysely's own rollback would then
          // fail and hide the first error, so the call opens and ends the transaction by hand.
          await connection.exec('begin');

          try {
            const value = await work(db.withPlugin(views), call);

            return { ok: true, value };
          } finally {
            if (connection.inTransaction) {
              await connection.exec('rollback');
            }
          }
        } finally {
          await db.destroy();

          // A metadata-only call never starts the dialect, so destroy can leave
          // the connection and its attachments open.
          await connection.close();
        }
      } finally {
        await releaseKeepers(held);
      }
    },
    close: async () => {
      current.clear();

      await Promise.all([...unclosed].map((keeper) => closeKeeper(keeper)));
    },
  };
}

async function openFile(path: string): Promise<OpenedFile> {
  try {
    const database = await connect(path, { readonly: true, experimental: ['multiprocess_wal'] });

    return { ok: true, database };
  } catch (error: unknown) {
    return { ok: false, error };
  }
}

function readCurrentFiles(
  locks: DisposableStack,
  storeDirectory: string,
  consumers: readonly ConsumerDeclaration[],
): Promise<CurrentFile[]> {
  return Promise.all(
    consumers.map(async (consumer) => {
      const path = await lockCurrentFile(locks, join(storeDirectory, consumer.name, 'current'));

      return { consumer, path };
    }),
  );
}

// Match Rust's shared, nonblocking flock on the version directory. A swap
// between resolution and locking means we must select the new version instead.
const library = platform() === 'darwin' ? 'libSystem.B.dylib' : 'libc.so.6';

const libc = dlopen(library, {
  flock: { args: ['i32', 'i32'], returns: 'i32' },
});

async function lockCurrentFile(locks: DisposableStack, current: string): Promise<string | null> {
  const sharedNonblocking = 1 | 4;

  for (;;) {
    const directory = await readRealPath(current);

    if (directory === null || locks.disposed) {
      return null;
    }

    const descriptor = openSync(directory, 'r');

    locks.defer(() => {
      closeSync(descriptor);
    });

    const acquired = libc.symbols.flock(descriptor, sharedNonblocking) === 0;

    if ((await readRealPath(current)) !== directory) {
      continue;
    }

    if (!acquired) {
      throw new Error(`Could not lock ${directory} for a store read`);
    }

    return readRealPath(join(directory, 'consumer.db'));
  }
}

async function readRealPath(path: string): Promise<string | null> {
  try {
    const resolved = await realpath(path);

    return resolved;
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
}

// A URI opens the file read-only. The path is percent-encoded, so a `?`, `#`, `%` or quote in a
// folder name stays part of the path.
function formatAttachStatement(file: AttachedFile): string {
  const encoded = encodeURI(file.path)
    .replaceAll('?', '%3F')
    .replaceAll('#', '%23')
    .replaceAll("'", '%27');

  return `ATTACH 'file:${encoded}?mode=ro' AS "${file.consumer.name.replaceAll('"', '""')}"`;
}
