import { expect, test } from 'bun:test';
import { z } from 'zod';
import { defineConsumer } from '../consumers/define-consumer.ts';
import { defineTable } from '../tables/define-table.ts';
import { definePresentation } from '../tools/define-presentation.ts';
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

test('it refuses a search field that is not one of the fields of the presentation', () => {
  const consumer = defineConsumer({
    name: 'quay_notice',
    entry: new URL('quay-notice.consumer.ts', import.meta.url),
    input: { mode: 'fact', streams: [] },
    tables: {
      quay_notice: defineTable({
        columns: {
          id: { kind: 'entityID' },
          title: { kind: 'text' },
          updated_at: { kind: 'timestamp' },
        },
        primaryKey: ['id'],
        indexes: [],
      }),
    },
    entityViews: [
      {
        table: 'quay_notice',
        kind: 'quay:notice',
        id: 'id',
        title: 'title',
        url: null,
        actor: null,
        updatedAt: 'updated_at',
      },
    ],
    reads: [],
    links: [],
  });

  const presentation = definePresentation({
    consumer,
    kind: 'quay:notice',
    searchField: 'text',
    summary: () => ({}),
    fields: {},
  });

  const plugin = definePlugin({
    name: 'quay',
    consumers: [consumer],
    presentations: [presentation],
  });

  const checked = checkDeployment({ name: 'pier', plugins: [plugin] });

  expect(checked).toMatchObject({
    ok: false,
    failure: [{ kind: 'invalid-mcp', message: 'Invalid search field text' }],
  });
});
