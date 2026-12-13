import { coreToolNames } from '@pepys/kit';
import { localTools } from '../../packages/cli/e2e/fixtures/e2e-deployment.ts';

// The service client that `local` mints for each run, and the variable of the supervisor's
// environment that holds its secret. Every tool the e2e deployment serves reads.
export const localMCPClient = {
  name: 'verify-local',
  secretEnv: 'PEPYS_VERIFY_LOCAL_MCP_SECRET',
  readTools: localTools,
};

// The read client of the deployed API, which holds only the read scope, so the server refuses any
// write that the read-only fence misses. Every tool the deployed deployment serves reads.
export const prodMCPClient = {
  name: 'wringer-ro',
  secretEnv: 'PEPYS_PROD_MCP_SECRET',
  readTools: [
    ...coreToolNames,
    'pepys_github_delivery',
    'pepys_telemetry_usage',
    'pepys_telemetry_requests',
    'pepys_boxxy_cost',
    'pepys_boxxy_timeline',
    'pepys_boxxy_compare',
  ],
};

// The deployed API's public origin, its OAuth issuer and the origin of its `/mcp` resource. Its
// tailnet name serves `/rpc` alone: the API's Host check refuses `/mcp` there.
export const prodOrigin = 'https://pepys.geoff.cloud';
