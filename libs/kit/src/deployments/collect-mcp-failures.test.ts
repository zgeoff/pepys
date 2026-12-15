import { expect, test } from 'bun:test';
import { z } from 'zod';
import { defineTool } from '../tools/define-tool.ts';
import { checkDeployment } from './check-deployment.ts';
import { definePlugin } from './define-plugin.ts';

function setupTest() {
  const summary = defineTool({
    name: 'pepys_quay_summary',
    description: 'Counts departures. Use it for a daily total. It omits vessel names.',
    narrow: 'Choose a single day.',
    input: z.object({}),
    output: z.object({ count: z.number() }),
    reads: [],
    handler: () => Promise.resolve({ count: 0 }),
  });

  const plugin = definePlugin({ name: 'quay', queries: [summary], tools: [summary] });

  return { summary, plugin };
}

test('it leaves every tool disabled when the deployment omits MCP', () => {
  const ctx = setupTest();
  const plugin = ctx.plugin;
  const summary = ctx.summary;

  expect(checkDeployment({ name: 'pier', plugins: [plugin] })).toMatchObject({
    ok: true,
    value: { tools: [], queries: [summary] },
  });
});

test('it exposes a selected procedure on both transports', () => {
  const ctx = setupTest();
  const plugin = ctx.plugin;
  const summary = ctx.summary;

  expect(
    checkDeployment({
      name: 'pier',
      plugins: [plugin],
      mcp: { tools: [summary.name], kinds: [], fields: {} },
    }),
  ).toMatchObject({ ok: true, value: { tools: [summary], queries: [summary] } });
});

test('it refuses an unknown tool, hidden kind and undeclared field', () => {
  const plugin = setupTest().plugin;

  const checked = checkDeployment({
    name: 'pier',
    plugins: [plugin],
    mcp: { tools: ['pepys_unknown'], kinds: ['dock:port'], fields: { 'dock:vessel': ['cargo'] } },
  });

  expect(checked).toMatchObject({
    ok: false,
    failure: [{ kind: 'invalid-mcp' }, { kind: 'invalid-mcp' }, { kind: 'invalid-mcp' }],
  });
});
