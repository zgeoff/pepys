// The API of the e2e deployment in a process of its own, which the search test starts with search
// by meaning on. The API of `pepys start` leaves it off, and serves no /mcp.
import { serveAPI } from '@pepys/api';
import { e2eDeployment } from './e2e-deployment.ts';

await serveAPI({ deployment: e2eDeployment, environment: process.env });
