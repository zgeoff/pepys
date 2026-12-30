import { expect, test } from 'bun:test';
import { updateEnv } from '@zgeoff/testing';
import { readNativeVariable } from './read-native-variable.ts';

test('it reads a variable that the process started with', () => {
  expect(readNativeVariable('PATH')).toBeString();
});

test('it does not see a variable that JavaScript set after the start', () => {
  updateEnv('PEPYS_TEST_LANTERN', 'lit');

  expect(readNativeVariable('PEPYS_TEST_LANTERN')).toBeUndefined();
});
