import { defineConsumer, defineTable } from '@pepys/kit';
import { workflowRunFamily } from './families/workflow-run-family.ts';

// One row for each workflow of a repo and each of its push runs and its scheduled runs, with the
// newest result of the repo's default branch. A scheduled run can run jobs that a push run skips,
// so the two events keep a row each.
export const githubWorkflowStatusConsumer = defineConsumer({
  name: 'github_workflow_status',
  entry: new URL('consumers/github-workflow-status.consumer.ts', import.meta.url),
  input: { mode: 'fact', streams: [workflowRunFamily.stream] },
  tables: {
    github_workflow_status: defineTable({
      columns: {
        // `github:workflow_status:<repository ID>:<event>:<workflow path>`
        id: { kind: 'entityID' },
        repository_id: { kind: 'entityID' },
        repository: { kind: 'text' },
        workflow_path: { kind: 'text' },
        event: { kind: 'text' },
        state: { kind: 'text' },
        run_id: { kind: 'integer' },
        run_number: { kind: 'integer' },
        run_attempt: { kind: 'integer' },
        run_url: { kind: 'text' },
        head_sha: { kind: 'text' },
        run_started_at: { kind: 'timestamp' },

        // GitHub sends no finish time, so this is the run's `updated_at`
        completed_at: { kind: 'timestamp' },
        last_passing_sha: { kind: 'text', nullable: true },
        failing_since: { kind: 'timestamp', nullable: true },
      },
      primaryKey: ['id'],
      indexes: [{ columns: ['repository_id'] }],
    }),
  },
  entityViews: [
    {
      table: 'github_workflow_status',
      kind: 'github:workflow_status',
      id: 'id',
      title: 'workflow_path',
      url: 'run_url',
      actor: null,
      updatedAt: 'completed_at',
    },
  ],
  reads: ['github_workflow_status'],
  links: [],
});
