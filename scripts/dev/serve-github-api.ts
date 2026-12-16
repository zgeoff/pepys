import { serveAPI } from '@pepys/api';
import { defineDeployment } from '@pepys/kit';
import { githubPlugin } from '@pepys/source-github';

await serveAPI({
  deployment: defineDeployment({ name: 'github', plugins: [githubPlugin] }),
  environment: process.env,
  argv: process.argv.slice(2),
});
