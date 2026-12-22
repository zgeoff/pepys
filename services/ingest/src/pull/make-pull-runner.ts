import type { CheckedDeployment, Logger, PullPath, Pulled, SourceDefinition } from '@pepys/kit';
import type { Clock } from '@zgeoff/std';
import type { BatchAppender } from '../fact-log/make-batch-appender.ts';
import type { ResyncMarks } from '../receive/resync-marks/create-resync-marks.ts';
import { writeBatch } from '../receive/write-batch.ts';
import type { StreamTurns } from '../receive/write-batch.ts';
import type { IngestFetch } from '../types.ts';
import { pickBatchPlan } from '../utils/pick-batch-plan.ts';
import { buildCursorRecord } from './cursors/build-cursor-record.ts';
import { cursorStream } from './cursors/cursor-stream.ts';
import { makeStrictFetch } from './make-strict-fetch.ts';
import { withSourceLock } from './with-source-lock.ts';
import type { SourceLocks } from './with-source-lock.ts';

export type PullPathName = 'live' | 'recovery' | 'backfill' | 'resync';

// `stored`: the batch and then the cursor record are in the log, and the next run starts from
// `cursor`. `not-stored`: an append failed, so the next run starts from the same cursor. Any other
// answer is the pull's own.
export type PullRun =
  | { kind: 'stored'; stored: number; cursor: string; isDone: boolean }
  | { kind: 'not-stored' }
  | { kind: 'refused'; reason: string }
  | Exclude<Pulled, { kind: 'batch' }>;

export type PullRunner = (
  source: string,
  path: PullPathName,
  cursor: string | null,
  signal: AbortSignal,
) => Promise<PullRun>;

interface PullRunnerDependencies {
  deployment: CheckedDeployment;

  // one value per name that a pull path's `env` lists
  secrets: Readonly<Record<string, string>>;
  append: BatchAppender;
  turns: StreamTurns;
  resyncMarks: ResyncMarks;
  clock: Clock;

  // what a pull's `fetch` sends every call to an outside API through
  fetch: IngestFetch;
  logger: Logger;
}

// The pull paths of one source run one after the other, in the order they were asked for, and the
// pull paths of two sources run at the same time. A run that waits for its source ends as refused
// when its signal aborts, and its pull never starts.
export function makePullRunner(dependencies: PullRunnerDependencies): PullRunner {
  const locks: SourceLocks = new Map();

  const pullFetch = makeStrictFetch(dependencies.fetch);

  return async (sourceName, pathName, cursor, signal) => {
    const source = dependencies.deployment.sources.find(
      (candidate) => candidate.name === sourceName,
    );

    const path = source === undefined ? undefined : findPullPath(source, pathName);

    if (source === undefined || path === undefined) {
      return { kind: 'refused', reason: `the source ${sourceName} has no ${pathName} pull` };
    }

    const run = await withSourceLock(locks, source.name, signal, () =>
      runPull(dependencies, { source, path, pathName, cursor, signal, fetch: pullFetch }),
    );

    return run === 'stopped'
      ? { kind: 'refused', reason: `the ${pathName} pull of ${sourceName} stopped before its turn` }
      : run;
  };
}

function findPullPath(source: SourceDefinition, pathName: PullPathName): PullPath | undefined {
  const path = source[pathName];

  return path?.kind === 'pull' ? path : undefined;
}

interface PullRequest {
  source: SourceDefinition;
  path: PullPath;
  pathName: PullPathName;
  cursor: string | null;
  signal: AbortSignal;
  fetch: (request: Request) => Promise<Response>;
}

// For a resync pull, removes each mark it was given that no tie set again since. A pull's fact is
// noted in no mark: a resynced fact ties with the body it replaces, and would mark its entity again
// on every run.
async function runPull(
  dependencies: PullRunnerDependencies,
  request: PullRequest,
): Promise<PullRun> {
  const source = request.source;
  const marks = request.pathName === 'resync' ? dependencies.resyncMarks.list(source.name) : [];
  const env: Record<string, string> = {};

  for (const name of request.path.env ?? []) {
    env[name] = dependencies.secrets[name] ?? '';
  }

  const pulled = await request.path.pull(request.cursor, {
    env,
    marks,
    now: () => dependencies.clock.now(),
    fetch: request.fetch,
    log: dependencies.logger,
    signal: request.signal,
  });

  if (pulled.kind !== 'batch') {
    return pulled;
  }

  const plan = pickBatchPlan(source, pulled.batch);

  if (!plan.ok) {
    return { kind: 'refused', reason: plan.failure.reason };
  }

  const outcome = await writeBatch(plan.value, dependencies);

  if (outcome !== 'stored') {
    return outcome === 'not-stored'
      ? { kind: 'not-stored' }
      : { kind: 'refused', reason: 'the log refused the batch' };
  }

  // A run that leaves the cursor where it was has nothing to save.
  if (pulled.cursor !== request.cursor) {
    const record = buildCursorRecord({
      source: source.name,
      path: request.pathName,
      cursor: pulled.cursor,
      nowMs: dependencies.clock.now(),
    });

    const saved = await writeBatch(new Map([[cursorStream, [[record]]]]), dependencies);

    if (saved !== 'stored') {
      return saved === 'not-stored'
        ? { kind: 'not-stored' }
        : { kind: 'refused', reason: 'the log refused the cursor record' };
    }
  }

  for (const mark of marks) {
    dependencies.resyncMarks.remove(source.name, mark);
  }

  return {
    kind: 'stored',
    stored: pulled.batch.facts.length,
    cursor: pulled.cursor,
    isDone: pulled.isDone,
  };
}
