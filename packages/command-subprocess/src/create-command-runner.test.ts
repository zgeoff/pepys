import { test } from 'bun:test';
import { commandRunnerContract } from '@pepys/cli/test-utils/command-runner-contract';
import { createCommandRunner } from './create-command-runner.ts';

test.each(commandRunnerContract)('it holds the contract: $title', async (contractCase) => {
  await contractCase.check(createCommandRunner);
});
