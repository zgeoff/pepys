import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { conformanceTests } from './conformance-tests.ts';
import { serveFeedFixture } from './serve-feed-fixture.ts';

// Runs the conformance tests of the Durable Streams server that read a JSON stream, against the
// production route's own code. vitest needs Node, so it runs as a child of this Bun process. The
// run fails when a listed test did not pass, a missing one included.
const reportSchema = z.object({ numPassedTests: z.number(), numFailedTests: z.number() });
const fixture = serveFeedFixture();

const reportDirectory = await mkdtemp(join(tmpdir(), 'pepys-feed-conformance-'));

const reportPath = join(reportDirectory, 'report.json');
const vitestPackage = import.meta.resolve('vitest/package.json');
const vitestBin = join(dirname(new URL(vitestPackage).pathname), 'vitest.mjs');

const alternatives = conformanceTests.map((name) =>
  name.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`),
);

const namePattern = `^(?:${alternatives.join('|')})$`;

const child = Bun.spawn(
  [
    'node',
    vitestBin,
    'run',
    '--config',
    join(import.meta.dir, 'vitest.config.ts'),
    '-t',
    namePattern,
    '--reporter=default',
    '--reporter=json',
    `--outputFile.json=${reportPath}`,
  ],
  {
    env: { ...process.env, CONFORMANCE_TEST_URL: fixture.url },
    stdout: 'inherit',
    stderr: 'inherit',
  },
);

const code = await child.exited;
const reportText = await readFile(reportPath, 'utf8');

const report = reportSchema.parse(JSON.parse(reportText));

await fixture.stop();

await rm(reportDirectory, { recursive: true, force: true });

const ranAll = report.numPassedTests === conformanceTests.length && report.numFailedTests === 0;

if (code === 0 && !ranAll) {
  console.error(
    `${conformanceTests.length} tests are listed, and ${report.numPassedTests} passed: a listed name may not exist`,
  );
}

const exitCode = code === 0 && ranAll ? 0 : 1;

process.exit(exitCode);
