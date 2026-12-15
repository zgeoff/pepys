import { expect, test } from 'bun:test';
import { systemClock } from '@zgeoff/std';
import { readFactLogFixtures, runFactLogFixture } from '../test-utils/run-fact-log-fixture.ts';
import { createMemoryFactLog } from './memory/create-memory-fact-log.ts';

test.each(readFactLogFixtures().map((fixture) => [fixture.title, fixture] as const))(
  'it %s, on the memory log',
  async (_title, fixture) => {
    const log = createMemoryFactLog({ streams: fixture.streams, clock: systemClock });

    const returned = await runFactLogFixture(log, fixture);

    expect(returned).toStrictEqual(fixture.calls.map((call) => call.returns));
  },
);
