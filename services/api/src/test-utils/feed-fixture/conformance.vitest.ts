import { runConformanceTests } from '@durable-streams/server-conformance-tests';

// vitest runs this file under Node, against the Bun server that run-feed-conformance.ts starts.
const baseUrl = process.env['CONFORMANCE_TEST_URL'];

if (baseUrl === undefined) {
  throw new Error('run-feed-conformance.ts sets CONFORMANCE_TEST_URL');
}

runConformanceTests({ baseUrl, longPollTimeoutMs: 2000 });
