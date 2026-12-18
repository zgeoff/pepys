import { expect, test } from 'bun:test';
import { buildGithubWorkflowRunDelivery } from './build-github-workflow-run-delivery.ts';

test('it builds a completed push run of Acme/Harbour with the number and conclusion', () => {
  const delivery = buildGithubWorkflowRunDelivery({
    deliveryID: 'd-8',
    runNumber: 26,
    conclusion: 'failure',
    completedAt: '2026-10-04T08:09:00Z',
  });

  const body: unknown = JSON.parse(delivery.body);

  expect({ ...delivery, body }).toStrictEqual({
    deliveryID: 'd-8',
    event: 'workflow_run',
    body: {
      action: 'completed',
      workflow_run: {
        id: 8_800_026,
        run_number: 26,
        run_attempt: 1,
        event: 'push',
        head_branch: 'main',
        head_sha: `${'d'.repeat(38)}1a`,
        conclusion: 'failure',
        path: '.github/workflows/main.yml',
        html_url: 'https://github.example/Acme/Harbour/actions/runs/8800026',
        run_started_at: '2026-10-04T08:00:00Z',
        updated_at: '2026-10-04T08:09:00Z',
      },
      repository: { id: 902, full_name: 'Acme/Harbour', default_branch: 'main' },
      sender: { id: 4401 },
    },
  });
});

test('it builds a run of the named branch', () => {
  const delivery = buildGithubWorkflowRunDelivery({
    deliveryID: 'd-9',
    runNumber: 27,
    conclusion: 'success',
    completedAt: '2026-10-04T08:19:00Z',
    branch: 'fix-tides',
  });

  expect(JSON.parse(delivery.body)).toMatchObject({ workflow_run: { head_branch: 'fix-tides' } });
});
