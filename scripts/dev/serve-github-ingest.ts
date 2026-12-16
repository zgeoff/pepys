import { serveIngest } from '@pepys/ingest';
import { defineDeployment } from '@pepys/kit';
import { githubPlugin } from '@pepys/source-github';
import { systemClock } from '@zgeoff/std';

await serveIngest({
  deployment: defineDeployment({ name: 'github', plugins: [githubPlugin] }),
  environment: process.env,
  clock: systemClock,
  fetch,
});
