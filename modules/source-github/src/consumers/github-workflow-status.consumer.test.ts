import { expect, test } from 'bun:test';
import { createStubHostRead } from '@pepys/kit/test-utils/create-stub-host-read';
import { applyFact } from './github-workflow-status.consumer.ts';

interface Streak {
  lastPassingSHA: string | null;
  failingSince: string | null;
}

interface RunOptions {
  runNumber?: number;
  runAttempt?: number;
  conclusion?: string | null;
  event?: string;
  branch?: string;
  path?: string;
  workflowPath?: string;
  headSHA?: string;
  updatedAt?: string;
}

function setupTest() {
  const rowID = 'github:workflow_status:771:push:.github/workflows/main.yml';
  const repository = { id: 771, full_name: 'wren/kite', default_branch: 'main' };

  const buildRunFact = (options: RunOptions = {}) => {
    const runNumber = options.runNumber ?? 1;
    const updatedAt = options.updatedAt ?? '2026-12-01T10:05:00Z';

    return {
      type: 'github.workflow_run.completed',
      at: updatedAt,
      payload: {
        action: 'completed',
        workflow_run: {
          id: 9000 + runNumber,
          run_number: runNumber,
          run_attempt: options.runAttempt ?? 1,
          event: options.event ?? 'push',
          head_branch: options.branch ?? 'main',
          head_sha: options.headSHA ?? `sha-${runNumber}`,
          conclusion: options.conclusion === undefined ? 'success' : options.conclusion,
          path: options.path ?? options.workflowPath ?? '.github/workflows/main.yml',
          html_url: `https://github.example/wren/kite/actions/runs/${9000 + runNumber}`,
          run_started_at: '2026-12-01T10:00:00Z',
          updated_at: updatedAt,
        },
        repository: { ...repository },
      },
    };
  };

  const rows = new Map<string, string>();

  createStubHostRead('GithubWorkflowStatus', rows);

  // Keeps each upserted row, as the host does, so the next fact reads it.
  const apply = (fact: unknown): unknown => {
    const operations: unknown = JSON.parse(applyFact(JSON.stringify(fact)));

    if (!Array.isArray(operations)) {
      throw new TypeError('applyFact did not return a list of operations');
    }

    const list: unknown[] = operations;

    for (const operation of list) {
      const upsert: unknown = Object.getOwnPropertyDescriptor(operation, 'upsert')?.value;
      const row: unknown = Object.getOwnPropertyDescriptor(upsert, 'github_workflow_status')?.value;
      const id: unknown = Object.getOwnPropertyDescriptor(row, 'id')?.value;

      if (typeof id !== 'string') {
        throw new TypeError('applyFact returned an operation with no workflow status row');
      }

      rows.set(id, JSON.stringify(row));
    }

    return operations;
  };

  const readRow = (id = rowID): unknown => {
    const stored = rows.get(id);

    return stored === undefined ? undefined : JSON.parse(stored);
  };

  // The row that `buildRunFact` leads to, with the streak columns the test expects.
  const buildRow = (options: RunOptions, streak: Streak) => {
    const runNumber = options.runNumber ?? 1;
    const event = options.event ?? 'push';
    const workflowPath = options.workflowPath ?? '.github/workflows/main.yml';

    return {
      id: `github:workflow_status:771:${event}:${workflowPath}`,
      repository_id: 'github:repo:771',
      repository: 'wren/kite',
      workflow_path: workflowPath,
      event,
      state: (options.conclusion ?? 'success') === 'success' ? 'passing' : 'failing',
      run_id: 9000 + runNumber,
      run_number: runNumber,
      run_attempt: options.runAttempt ?? 1,
      run_url: `https://github.example/wren/kite/actions/runs/${9000 + runNumber}`,
      head_sha: options.headSHA ?? `sha-${runNumber}`,
      run_started_at: '2026-12-01T10:00:00Z',
      completed_at: options.updatedAt ?? '2026-12-01T10:05:00Z',
      last_passing_sha: streak.lastPassingSHA,
      failing_since: streak.failingSince,
    };
  };

  const buildUpsert = (row: ReturnType<typeof buildRow>) => [
    { upsert: { github_workflow_status: row } },
  ];

  const passed: Streak = { lastPassingSHA: 'sha-1', failingSince: null };

  return { rows, rowID, passed, buildRunFact, buildRow, buildUpsert, apply, readRow };
}

test('it upserts the row of a passing push run on the default branch', () => {
  const ctx = setupTest();
  const run = { runNumber: 7, headSHA: 'a4c8d84' };

  expect(ctx.apply(ctx.buildRunFact(run))).toStrictEqual(
    ctx.buildUpsert(ctx.buildRow(run, { lastPassingSHA: 'a4c8d84', failingSince: null })),
  );
});

test.each(['failure', 'timed_out', 'startup_failure'])(
  'it upserts a failing row for a %s run',
  (conclusion) => {
    const ctx = setupTest();
    const run = { conclusion };

    expect(ctx.apply(ctx.buildRunFact(run))).toStrictEqual(
      ctx.buildUpsert(
        ctx.buildRow(run, { lastPassingSHA: null, failingSince: '2026-12-01T10:05:00Z' }),
      ),
    );
  },
);

test.each(['cancelled', 'skipped', 'neutral', 'action_required', 'stale', null])(
  'it changes nothing for a run that concluded %s',
  (conclusion) => {
    const ctx = setupTest();

    expect(ctx.apply(ctx.buildRunFact({ conclusion }))).toStrictEqual([]);
  },
);

test('it keeps the state of a run after one that concluded cancelled', () => {
  const ctx = setupTest();
  const failed = { runNumber: 1, conclusion: 'failure' };

  ctx.apply(ctx.buildRunFact(failed));

  expect(ctx.apply(ctx.buildRunFact({ runNumber: 2, conclusion: 'cancelled' }))).toStrictEqual([]);

  expect(ctx.readRow()).toStrictEqual(
    ctx.buildRow(failed, { lastPassingSHA: null, failingSince: '2026-12-01T10:05:00Z' }),
  );
});

test('it ignores a run on a branch other than the default branch', () => {
  const ctx = setupTest();

  expect(ctx.apply(ctx.buildRunFact({ branch: 'fix-retries' }))).toStrictEqual([]);
});

test.each(['workflow_dispatch', 'pull_request', 'release'])(
  'it ignores a run that the %s event started',
  (event) => {
    const ctx = setupTest();

    expect(ctx.apply(ctx.buildRunFact({ event }))).toStrictEqual([]);
  },
);

test('it keeps a row each for the push runs and the scheduled runs of a workflow', () => {
  const ctx = setupTest();
  const push = { runNumber: 4, event: 'push', conclusion: 'success' };
  const schedule = { runNumber: 2, event: 'schedule', conclusion: 'failure' };

  ctx.apply(ctx.buildRunFact(push));
  ctx.apply(ctx.buildRunFact(schedule));

  expect({
    push: ctx.readRow('github:workflow_status:771:push:.github/workflows/main.yml'),
    schedule: ctx.readRow('github:workflow_status:771:schedule:.github/workflows/main.yml'),
  }).toStrictEqual({
    push: ctx.buildRow(push, { lastPassingSHA: 'sha-4', failingSince: null }),
    schedule: ctx.buildRow(schedule, {
      lastPassingSHA: null,
      failingSince: '2026-12-01T10:05:00Z',
    }),
  });
});

test('it keeps a row each for two workflows of one repo', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ path: '.github/workflows/main.yml' }));
  ctx.apply(ctx.buildRunFact({ path: '.github/workflows/audit.yml' }));

  expect(ctx.rows.size).toBe(2);
});

test('it strips the ref from the path of a workflow', () => {
  const ctx = setupTest();
  const run = { path: '.github/workflows/main.yml@refs/heads/main' };

  expect(ctx.apply(ctx.buildRunFact(run))).toStrictEqual(
    ctx.buildUpsert(ctx.buildRow({}, ctx.passed)),
  );
});

test.each(['.yml', '.yaml'])(
  'it keeps an @ in the file name of a workflow with a %s ref after it',
  (extension) => {
    const ctx = setupTest();
    const workflowPath = `.github/workflows/ship@eu${extension}`;

    expect(ctx.apply(ctx.buildRunFact({ path: `${workflowPath}@refs/heads/main` }))).toStrictEqual(
      ctx.buildUpsert(ctx.buildRow({ workflowPath }, ctx.passed)),
    );
  },
);

test('it keeps a row each for two workflows whose names differ after an @', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ runNumber: 9, path: '.github/workflows/ship@eu.yml' }));

  const failing = { runNumber: 4, conclusion: 'failure', path: '.github/workflows/ship@us.yml' };

  expect(ctx.apply(ctx.buildRunFact(failing))).toStrictEqual(
    ctx.buildUpsert(
      ctx.buildRow(
        { runNumber: 4, conclusion: 'failure', workflowPath: '.github/workflows/ship@us.yml' },
        { lastPassingSHA: null, failingSince: '2026-12-01T10:05:00Z' },
      ),
    ),
  );

  expect(ctx.rows.size).toBe(2);
});

test('it takes the default branch from the repository of the same payload', () => {
  const ctx = setupTest();
  const fact = ctx.buildRunFact({ branch: 'trunk' });

  fact.payload.repository.default_branch = 'trunk';

  expect(ctx.apply(fact)).toStrictEqual(ctx.buildUpsert(ctx.buildRow({}, ctx.passed)));
});

test('it takes a run with a higher run number', () => {
  const ctx = setupTest();
  const failed = { runNumber: 4, conclusion: 'failure' };

  ctx.apply(ctx.buildRunFact({ runNumber: 3, conclusion: 'success' }));

  expect(ctx.apply(ctx.buildRunFact(failed))).toStrictEqual(
    ctx.buildUpsert(
      ctx.buildRow(failed, { lastPassingSHA: 'sha-3', failingSince: '2026-12-01T10:05:00Z' }),
    ),
  );
});

test('it takes a rerun with a higher attempt of the same run', () => {
  const ctx = setupTest();
  const rerun = { runNumber: 3, runAttempt: 2, conclusion: 'success' };

  ctx.apply(ctx.buildRunFact({ runNumber: 3, runAttempt: 1, conclusion: 'failure' }));

  expect(ctx.apply(ctx.buildRunFact(rerun))).toStrictEqual(
    ctx.buildUpsert(ctx.buildRow(rerun, { lastPassingSHA: 'sha-3', failingSince: null })),
  );
});

test('it ignores an older run that arrives after a newer one', () => {
  const ctx = setupTest();
  const newer = { runNumber: 5, conclusion: 'success' };

  ctx.apply(ctx.buildRunFact(newer));

  const operations = ctx.apply(ctx.buildRunFact({ runNumber: 4, conclusion: 'failure' }));

  expect({ operations, row: ctx.readRow() }).toStrictEqual({
    operations: [],
    row: ctx.buildRow(newer, { lastPassingSHA: 'sha-5', failingSince: null }),
  });
});

test('it ignores an older attempt of the same run', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ runNumber: 5, runAttempt: 2, conclusion: 'success' }));

  expect(
    ctx.apply(ctx.buildRunFact({ runNumber: 5, runAttempt: 1, conclusion: 'failure' })),
  ).toStrictEqual([]);
});

test('it ignores a higher attempt of an older run', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ runNumber: 6, runAttempt: 1, conclusion: 'success' }));

  expect(
    ctx.apply(ctx.buildRunFact({ runNumber: 5, runAttempt: 3, conclusion: 'failure' })),
  ).toStrictEqual([]);
});

test('it changes nothing for a second fact of the same run and attempt', () => {
  const ctx = setupTest();
  const run = { runNumber: 5, conclusion: 'failure' };
  const fact = ctx.buildRunFact(run);

  ctx.apply(fact);

  expect({ operations: ctx.apply(fact), row: ctx.readRow() }).toStrictEqual({
    operations: [],
    row: ctx.buildRow(run, { lastPassingSHA: null, failingSince: '2026-12-01T10:05:00Z' }),
  });
});

test('it follows last_passing_sha and failing_since through pass, fail, fail, pass', () => {
  const ctx = setupTest();
  const first = { runNumber: 1, conclusion: 'success', updatedAt: '2026-12-01T10:00:00Z' };
  const second = { runNumber: 2, conclusion: 'failure', updatedAt: '2026-12-01T11:00:00Z' };
  const third = { runNumber: 3, conclusion: 'failure', updatedAt: '2026-12-01T12:00:00Z' };
  const fourth = { runNumber: 4, conclusion: 'success', updatedAt: '2026-12-01T13:00:00Z' };
  const seen = [first, second, third, fourth].map((step) => ctx.apply(ctx.buildRunFact(step)));

  expect(seen).toStrictEqual([
    ctx.buildUpsert(ctx.buildRow(first, { lastPassingSHA: 'sha-1', failingSince: null })),
    ctx.buildUpsert(
      ctx.buildRow(second, { lastPassingSHA: 'sha-1', failingSince: '2026-12-01T11:00:00Z' }),
    ),
    ctx.buildUpsert(
      ctx.buildRow(third, { lastPassingSHA: 'sha-1', failingSince: '2026-12-01T11:00:00Z' }),
    ),
    ctx.buildUpsert(ctx.buildRow(fourth, { lastPassingSHA: 'sha-4', failingSince: null })),
  ]);
});

test('it starts a new streak when a failing run follows a passing one', () => {
  const ctx = setupTest();
  const last = { runNumber: 3, conclusion: 'failure', updatedAt: '2026-12-01T11:00:00Z' };

  ctx.apply(
    ctx.buildRunFact({ runNumber: 1, conclusion: 'failure', updatedAt: '2026-12-01T09:00:00Z' }),
  );

  ctx.apply(
    ctx.buildRunFact({ runNumber: 2, conclusion: 'success', updatedAt: '2026-12-01T10:00:00Z' }),
  );

  expect(ctx.apply(ctx.buildRunFact(last))).toStrictEqual(
    ctx.buildUpsert(
      ctx.buildRow(last, { lastPassingSHA: 'sha-2', failingSince: '2026-12-01T11:00:00Z' }),
    ),
  );
});

test.each([
  'run_number',
  'run_attempt',
  'head_sha',
  'html_url',
  'run_started_at',
  'updated_at',
  'path',
  'id',
])('it changes nothing for a run that lacks %s', (field) => {
  const ctx = setupTest();
  const fact = ctx.buildRunFact();

  Reflect.deleteProperty(fact.payload.workflow_run, field);

  expect(ctx.apply(fact)).toStrictEqual([]);
});

test.each(['id', 'full_name', 'default_branch'])(
  'it changes nothing for a run whose repository lacks %s',
  (field) => {
    const ctx = setupTest();
    const fact = ctx.buildRunFact();

    Reflect.deleteProperty(fact.payload.repository, field);

    expect(ctx.apply(fact)).toStrictEqual([]);
  },
);

test('it keeps the stored row when a later fact lacks a field', () => {
  const ctx = setupTest();
  const fact = ctx.buildRunFact({ runNumber: 2 });

  ctx.apply(ctx.buildRunFact({ runNumber: 1 }));
  Reflect.deleteProperty(fact.payload.workflow_run, 'head_sha');

  expect(ctx.apply(fact)).toStrictEqual([]);
  expect(ctx.readRow()).toStrictEqual(ctx.buildRow({ runNumber: 1 }, ctx.passed));
});
