import { isRecord } from '../utils/is-record.ts';

export interface CiSettingsInput {
  // the parsed .github/ci.yml
  settings: unknown;

  // the names of the scripts that package.json holds
  packageScripts: readonly string[];

  // the parsed .github/workflows/main.yml
  mainWorkflow: unknown;
}

// Collects each way .github/ci.yml and main.yml disagree with package.json or with each other:
// a listed script that package.json lacks, a slow-test job with no `slow-tests` entry or an entry
// with no job, a job with no picker condition, and a release job off a push or before a test.
export function collectCiSettingsProblems(input: CiSettingsInput): string[] {
  const settings = isRecord(input.settings) ? input.settings : {};
  const jobs = getJobs(input.mainWorkflow);

  return [
    ...collectScriptProblems(settings['scripts'], input.packageScripts),
    ...collectSlowTestProblems(settings['slow-tests'], jobs),
    ...collectUnpickedProblems(jobs),
    ...collectReleaseProblems(jobs),
  ];
}

function getJobs(workflow: unknown): Record<string, unknown> {
  const jobs = isRecord(workflow) ? workflow['jobs'] : undefined;

  return isRecord(jobs) ? jobs : {};
}

function collectScriptProblems(scripts: unknown, packageScripts: readonly string[]): string[] {
  const listed: readonly unknown[] = Array.isArray(scripts) ? scripts : [];

  return listed
    .filter((name) => typeof name === 'string' && !packageScripts.includes(name))
    .map((name) => `.github/ci.yml lists the script ${String(name)}, which package.json lacks`);
}

function collectSlowTestProblems(slowTests: unknown, jobs: Record<string, unknown>): string[] {
  const entries = isRecord(slowTests) ? Object.keys(slowTests) : [];

  const picked = Object.entries(jobs).flatMap(([jobName, job]) =>
    collectPickedTests(job).map((testName) => ({ jobName, testName })),
  );

  const unlisted = picked
    .filter((test) => !entries.includes(test.testName))
    .map((test) => `main.yml job ${test.jobName} is a slow test with no slow-tests entry`);

  const unrun = entries
    .filter((entry) => !picked.some((test) => test.testName === entry))
    .map((entry) => `.github/ci.yml has a slow-tests entry ${entry} that no main.yml job runs`);

  return [...unlisted, ...unrun];
}

const PICKED_TEST = /fromJSON\(needs\.pick-tests\.outputs\.runs\)\['(?<name>[^']+)'\]/gu;

function collectPickedTests(job: unknown): string[] {
  const condition = isRecord(job) ? job['if'] : undefined;

  if (typeof condition !== 'string') {
    return [];
  }

  return [...condition.matchAll(PICKED_TEST)].flatMap((match) => match.groups?.['name'] ?? []);
}

// the jobs that run on every Main event by design; any other job needs a picker condition
const EVERY_EVENT_JOB_NAMES = new Set(['pick-tests', 'checks', 'rust', 'agent-sdk-bump', 'pack']);

function collectUnpickedProblems(jobs: Record<string, unknown>): string[] {
  const releaseNames = collectReleaseNames(jobs);

  return Object.entries(jobs)
    .filter(
      ([name, job]) =>
        !releaseNames.includes(name) &&
        !EVERY_EVENT_JOB_NAMES.has(name) &&
        collectPickedTests(job).length === 0,
    )
    .map(
      ([name]) =>
        `main.yml job ${name} has no picker condition, so it runs on every Main event; give it a slow-tests entry and a pick-tests condition`,
    );
}

const RELEASE_JOB_NAMES = new Set(['release', 'publish', 'host-release']);

function collectReleaseNames(jobs: Record<string, unknown>): string[] {
  return Object.entries(jobs)
    .filter(([name, job]) => RELEASE_JOB_NAMES.has(name) || isReleaseCall(job))
    .map(([name]) => name);
}

const RELEASE_USES = /\/(?:release-please|npm-publish)\.yml@/u;

function isReleaseCall(job: unknown): boolean {
  const uses = isRecord(job) ? job['uses'] : undefined;

  return typeof uses === 'string' && RELEASE_USES.test(uses);
}

function collectReleaseProblems(jobs: Record<string, unknown>): string[] {
  const releaseNames = collectReleaseNames(jobs);
  const testNames = Object.keys(jobs).filter((name) => !releaseNames.includes(name));

  return releaseNames.flatMap((name) => {
    const job = jobs[name];
    const condition = isRecord(job) && typeof job['if'] === 'string' ? job['if'] : '';
    const problems: string[] = [];

    if (!isPushOnly(condition)) {
      problems.push(`main.yml release job ${name} does not run on a push only`);
    }

    const reached = collectReached(name, jobs, releaseNames);
    const missed = testNames.filter((test) => !reached.has(test));

    if (missed.length > 0) {
      problems.push(`main.yml release job ${name} does not need ${missed.join(', ')}`);
    }

    return problems;
  });
}

const EVENT_COMPARISON = /github\.event_name\s*(?<operator>==|!=)\s*'(?<event>[^']+)'/gu;

// true when the condition compares with push alone, and has no `||` that lets another event through
function isPushOnly(condition: string): boolean {
  const comparisons = [...condition.matchAll(EVENT_COMPARISON)];

  return (
    comparisons.length > 0 &&
    !condition.includes('||') &&
    comparisons.every(
      (match) => match.groups?.['operator'] === '==' && match.groups['event'] === 'push',
    )
  );
}

// every job that a job sees a result of: the jobs it needs, and the jobs that each release job in
// them needs in turn. A test job's own needs do not count: `needs.*.result` holds only the jobs a
// job needs directly, so a test job that waits for another does not make a release job see it.
function collectReached(
  name: string,
  jobs: Record<string, unknown>,
  releaseNames: readonly string[],
): Set<string> {
  const reached = new Set<string>();

  const queue = [...collectNeeds(jobs[name])];

  for (const next of queue) {
    if (!reached.has(next)) {
      reached.add(next);

      if (releaseNames.includes(next)) {
        queue.push(...collectNeeds(jobs[next]));
      }
    }
  }

  return reached;
}

function collectNeeds(job: unknown): string[] {
  const needs = isRecord(job) ? job['needs'] : undefined;

  if (typeof needs === 'string') {
    return [needs];
  }

  const list: readonly unknown[] = Array.isArray(needs) ? needs : [];

  return list.filter((name) => typeof name === 'string');
}
