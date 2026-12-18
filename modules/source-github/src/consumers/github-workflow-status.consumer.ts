import {
  initGithubWorkflowStatusModel,
  readGithubWorkflowStatusRow,
  toGithubWorkflowStatusID,
  updateGithubWorkflowStatusModel,
} from '../generated/github-workflow-status-boundary.ts';
import type {
  EntityID,
  GithubWorkflowStatusMessage,
  GithubWorkflowStatusModel,
  GithubWorkflowStatusOperation,
  GithubWorkflowStatusRow,
} from '../generated/github-workflow-status-boundary.ts';
import { findField } from '../utils/find-field.ts';

export type {
  GithubWorkflowStatusMessage,
  GithubWorkflowStatusModel,
} from '../generated/github-workflow-status-boundary.ts';

// scriptc takes the model and message types through a re-export, but not the two functions
export function init(): GithubWorkflowStatusModel {
  return initGithubWorkflowStatusModel();
}

export function update(
  model: GithubWorkflowStatusModel,
  message: GithubWorkflowStatusMessage,
): GithubWorkflowStatusModel {
  return updateGithubWorkflowStatusModel(model, message);
}

export function applyFact(factJSON: string): string {
  return JSON.stringify(mapFact(factJSON));
}

// The fields of a finished run that the row needs. The consumer reads them with a check of its own,
// and not through the fact family's schema, which asks only for the run's ID: a stored run that
// lacks one of these fields gives no row, and never stops the consumer.
interface FinishedRun {
  repositoryID: number;
  repository: string;
  workflowPath: string;
  event: string;
  state: string;
  runID: number;
  runNumber: number;
  runAttempt: number;
  runURL: string;
  headSHA: string;
  startedAt: string;
  completedAt: string;
}

// A run that arrives after a newer one changes nothing, so a late fact leaves `last_passing_sha`
// and `failing_since` as the newer run left them. A second fact for one run and attempt changes
// nothing either.
function mapFact(factJSON: string): GithubWorkflowStatusOperation[] {
  const run = pickFinishedRun(JSON.parse(factJSON));

  if (run === undefined) {
    return [];
  }

  const id = toGithubWorkflowStatusID(`${run.repositoryID}:${run.event}:${run.workflowPath}`);
  const stored = readGithubWorkflowStatusRow(id);

  if (stored !== undefined && !isNewer(run, stored)) {
    return [];
  }

  return [{ upsert: { github_workflow_status: buildRow(id, run, stored) } }];
}

function isNewer(run: FinishedRun, stored: GithubWorkflowStatusRow): boolean {
  if (run.runNumber !== stored.run_number) {
    return run.runNumber > stored.run_number;
  }

  return run.runAttempt > stored.run_attempt;
}

function buildRow(
  id: GithubWorkflowStatusRow['id'],
  run: FinishedRun,
  stored: GithubWorkflowStatusRow | undefined,
): GithubWorkflowStatusRow {
  const passing = run.state === 'passing';

  // A failing run starts a streak only when the row was passing or new.
  const wasFailing = stored !== undefined && stored.state === 'failing';
  const streakStart = wasFailing ? stored.failing_since : run.completedAt;

  return {
    id,
    repository_id: toEntityID(`github:repo:${run.repositoryID}`),
    repository: run.repository,
    workflow_path: run.workflowPath,
    event: run.event,
    state: run.state,
    run_id: run.runID,
    run_number: run.runNumber,
    run_attempt: run.runAttempt,
    run_url: run.runURL,
    head_sha: run.headSHA,
    run_started_at: run.startedAt,
    completed_at: run.completedAt,
    last_passing_sha: passing ? run.headSHA : (stored?.last_passing_sha ?? null),
    failing_since: passing ? null : streakStart,
  };
}

// Only a push run or a scheduled run on the repo's default branch counts, and only a conclusion that
// says pass or fail. A run started by hand can run some of its jobs, so it shows nothing about the
// branch.
function pickFinishedRun(fact: unknown): FinishedRun | undefined {
  const payload = findField(fact, 'payload');
  const run = findField(payload, 'workflow_run');
  const repository = findField(payload, 'repository');
  const repositoryID = findField(repository, 'id');
  const fullName = findField(repository, 'full_name');
  const defaultBranch = findField(repository, 'default_branch');
  const event = findField(run, 'event');
  const branch = findField(run, 'head_branch');
  const state = toState(findField(run, 'conclusion'));
  const path = findField(run, 'path');

  if (typeof repositoryID !== 'number' || typeof fullName !== 'string') {
    return undefined;
  }

  if (typeof defaultBranch !== 'string' || typeof branch !== 'string' || branch !== defaultBranch) {
    return undefined;
  }

  if (typeof event !== 'string' || (event !== 'push' && event !== 'schedule')) {
    return undefined;
  }

  if (state === undefined || typeof path !== 'string') {
    return undefined;
  }

  const workflowPath = stripRef(path);
  const numbers = pickRunNumbers(run);
  const texts = pickRunTexts(run);

  if (workflowPath === '' || numbers === undefined || texts === undefined) {
    return undefined;
  }

  return {
    repositoryID,
    repository: fullName,
    workflowPath,
    event,
    state,
    ...numbers,
    ...texts,
  };
}

function pickRunNumbers(
  run: unknown,
): Pick<FinishedRun, 'runAttempt' | 'runID' | 'runNumber'> | undefined {
  const runID = findField(run, 'id');
  const runNumber = findField(run, 'run_number');
  const runAttempt = findField(run, 'run_attempt');

  if (typeof runID !== 'number' || typeof runNumber !== 'number') {
    return undefined;
  }

  if (typeof runAttempt !== 'number') {
    return undefined;
  }

  return { runID, runNumber, runAttempt };
}

function pickRunTexts(
  run: unknown,
): Pick<FinishedRun, 'completedAt' | 'headSHA' | 'runURL' | 'startedAt'> | undefined {
  const runURL = findField(run, 'html_url');
  const headSHA = findField(run, 'head_sha');
  const startedAt = findField(run, 'run_started_at');
  const completedAt = findField(run, 'updated_at');

  if (typeof runURL !== 'string' || typeof headSHA !== 'string') {
    return undefined;
  }

  if (typeof startedAt !== 'string' || typeof completedAt !== 'string') {
    return undefined;
  }

  return { runURL, headSHA, startedAt, completedAt };
}

// Any other conclusion, such as `cancelled`, says nothing about the branch.
function toState(conclusion: unknown): string | undefined {
  if (conclusion === 'success') {
    return 'passing';
  }

  if (conclusion === 'failure' || conclusion === 'timed_out' || conclusion === 'startup_failure') {
    return 'failing';
  }

  return undefined;
}

// GitHub gives a path such as `.github/workflows/main.yml@refs/heads/main` for a run of a workflow
// that a ref named, so the same workflow keeps one row across refs. Only an `@` after the file
// extension starts a ref: one in the file name, as in `ship@eu.yml`, belongs to the name.
function stripRef(path: string): string {
  for (const extension of ['.yml@', '.yaml@']) {
    const at = path.indexOf(extension);

    if (at !== -1) {
      return path.slice(0, at + extension.length - 1);
    }
  }

  return path;
}

function isEntityID(text: string): text is EntityID {
  return text.length > 0;
}

function toEntityID(text: string): EntityID {
  if (!isEntityID(text)) {
    throw new Error('an entity ID is never empty');
  }

  return text;
}
