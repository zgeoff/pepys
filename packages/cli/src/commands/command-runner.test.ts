import { test } from 'bun:test';
import {
  commandRunnerContract,
  commandRunnerContractAnswers,
} from '../test-utils/command-runner-contract.ts';
import { createFakeCommandRunner } from '../test-utils/create-fake-command-runner.ts';

test.each(commandRunnerContract)('it holds the contract: $title', async (contractCase) => {
  await contractCase.check(() => createFakeCommandRunner(commandRunnerContractAnswers));
});
