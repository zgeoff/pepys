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
// with no job, and a release job that can run off a push or before every test job passed.
export function collectCiSettingsProblems(input: CiSettingsInput): string[] {
  const settings = isRecord(input.settings) ? input.settings : {};
  const jobs = getJobs(input.mainWorkflow);

  return [
    ...collectScriptProblems(settings['scripts'], input.packageScripts),
    ...collectSlowTestProblems(settings['slow-tests'], jobs),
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

const RELEASE_JOB_NAMES = new Set(['release', 'publish', 'host-release']);

function collectReleaseProblems(jobs: Record<string, unknown>): string[] {
  const releaseNames = Object.entries(jobs)
    .filter(([name, job]) => RELEASE_JOB_NAMES.has(name) || isReleaseCall(job))
    .map(([name]) => name);

  const testNames = Object.keys(jobs).filter((name) => !releaseNames.includes(name));

  return releaseNames.flatMap((name) => {
    const job = jobs[name];
    const condition = isRecord(job) && typeof job['if'] === 'string' ? job['if'] : '';
    const problems: string[] = [];

    if (!condition.includes("github.event_name == 'push'")) {
      problems.push(`main.yml release job ${name} does not run on a push only`);
    }

    const reached = collectReached(name, jobs);
    const missed = testNames.filter((test) => !reached.has(test));

    if (missed.length > 0) {
      problems.push(`main.yml release job ${name} does not need ${missed.join(', ')}`);
    }

    return problems;
  });
}

const RELEASE_USES = /\/(?:release-please|npm-publish)\.yml@/u;

function isReleaseCall(job: unknown): boolean {
  const uses = isRecord(job) ? job['uses'] : undefined;

  return typeof uses === 'string' && RELEASE_USES.test(uses);
}

// every job that a job waits for, through the jobs it needs, and theirs in turn
function collectReached(name: string, jobs: Record<string, unknown>): Set<string> {
  const reached = new Set<string>();

  const queue = [...collectNeeds(jobs[name])];

  for (const next of queue) {
    if (!reached.has(next)) {
      reached.add(next);
      queue.push(...collectNeeds(jobs[next]));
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
