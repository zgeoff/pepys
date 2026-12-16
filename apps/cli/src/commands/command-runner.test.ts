import { test } from 'bun:test';
import { createCommandRunner } from '@pepys/command-subprocess';
import {
  commandRunnerContract,
  commandRunnerContractAnswers,
} from '../test-utils/command-runner-contract.ts';
import { createFakeCommandRunner } from '../test-utils/create-fake-command-runner.ts';

test.each(commandRunnerContract)(
  'it holds the contract on the fake: $title',
  async (contractCase) => {
    await contractCase.check(() => createFakeCommandRunner(commandRunnerContractAnswers));
  },
);

// The adapter package never imports `@pepys/cli`, so this file runs the contract against it.
test.each(commandRunnerContract)(
  'it holds the contract on the real adapter: $title',
  async (contractCase) => {
    await contractCase.check(createCommandRunner);
  },
);
