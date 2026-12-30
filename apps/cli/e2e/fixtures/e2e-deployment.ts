import { coreToolNames, defineDeployment } from '@pepys/kit';
import { ledgerPlugin } from '@pepys/ledger-plugin';
import { githubPlugin } from '@pepys/source-github';
import { buildTelemetryTools, telemetryPlugin } from '@pepys/source-telemetry';
import { logbookPlugin } from 'logbook-plugin';

const tools = buildTelemetryTools({
  dock: { issuer: 'harbour-broker', subject: 'verify-agent' },
  fleet: { issuer: 'harbour-broker', subject: 'imp-7731' },
});

const plugins = [
  githubPlugin,
  { ...telemetryPlugin, tools: [tools.usage, tools.requests] },
  logbookPlugin,
  ledgerPlugin,
] as const;

export const localTools = [
  ...coreToolNames,
  ...plugins.flatMap((plugin) => plugin.tools.map((tool) => tool.name)),
];

// The deployment of the e2e lane: two pepys plug-ins, one from outside the packages, and the stub
// scope consumer. `bun run consumers:build` compiles it, and ingest, the host and the API of the
// lane run it.
export const e2eDeployment = defineDeployment({
  name: 'e2e',
  plugins,
  feeds: ['ledger_account', 'logbook_voyage', 'github_workflow_status'],
  mcp: {
    tools: localTools,
    kinds: plugins.flatMap((plugin) => plugin.entityKinds),
    fields: {
      'github:pull_request': ['body'],
      'github:issue': ['body'],
      'github:pull_request_review': ['body'],
      'github:review_comment': ['body'],
      'github:issue_comment': ['body'],
    },
  },
});
