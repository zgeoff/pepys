import type { GithubDelivery } from './build-github-delivery.ts';

interface WorkflowRunDeliveryParameters {
  deliveryID: string;
  runNumber: number;
  conclusion: string;
  completedAt: string;

  // `main`, the default branch of the repository, when absent
  branch?: string;
}

// The body of one completed `workflow_run` delivery: a push run of `.github/workflows/main.yml` in
// the invented repository Acme/Harbour. The run's GitHub ID and commit follow from its number.
export function buildGithubWorkflowRunDelivery(
  parameters: WorkflowRunDeliveryParameters,
): GithubDelivery {
  const runID = 8_800_000 + parameters.runNumber;

  const body = JSON.stringify({
    action: 'completed',
    workflow_run: {
      id: runID,
      run_number: parameters.runNumber,
      run_attempt: 1,
      event: 'push',
      head_branch: parameters.branch ?? 'main',
      head_sha: parameters.runNumber.toString(16).padStart(40, 'd'),
      conclusion: parameters.conclusion,
      path: '.github/workflows/main.yml',
      html_url: `https://github.example/Acme/Harbour/actions/runs/${runID}`,
      run_started_at: '2026-10-04T08:00:00Z',
      updated_at: parameters.completedAt,
    },
    repository: { id: 902, full_name: 'Acme/Harbour', default_branch: 'main' },
    sender: { id: 4401 },
  });

  return { deliveryID: parameters.deliveryID, event: 'workflow_run', body };
}
