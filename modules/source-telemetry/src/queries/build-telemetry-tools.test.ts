import { expect, onTestFinished, test } from 'bun:test';
import { createTestStore } from '@pepys/testing';
import { sql } from 'kysely';
import { readOtlpFacts } from '../otlp/read-otlp-facts.ts';
import { products } from '../products/products.ts';
import { telemetryPlugin, telemetrySource } from '../telemetry-plugin.ts';
import { buildLogsExport } from '../test-utils/build-logs-export.ts';
import { buildTelemetryScope, buildTelemetryTools } from './build-telemetry-tools.ts';

async function setupTest() {
  interface Period {
    from: string;
    until: string;
  }

  const store = await createTestStore({ plugins: [telemetryPlugin] });

  onTestFinished(() => store[Symbol.asyncDispose]());

  const senders = {
    bay: { issuer: 'coast', subject: 'bay' },
    hill: { issuer: 'coast', subject: 'hill' },
  };

  const tools = buildTelemetryTools(senders);

  for (const sender of Object.values(senders)) {
    const body = buildLogsExport(
      'claude_code',
      { 'atc.session.id': 'tide' },
      ['kite', 'tern'].map((model) => ({
        'event.name': 'api_request',
        'session.id': 'wake',
        'event.timestamp': '2026-09-01T12:12:00.000Z',
        request_id: `${sender.subject}-${model}`,
        model,
        cost_usd: 0.5,
        input_tokens: 100,
        output_tokens: 3,
        cache_read_tokens: 0,
        cache_creation_tokens: 0,
      })),
    );

    const facts = readOtlpFacts(body, { products, sessionAttribute: 'atc.session.id' }).facts;

    await store.apply(telemetrySource, facts, { sender });
  }

  const session = 'telemetry:session:tide';

  return {
    plan: (table: string) =>
      store.reader.withConsumers(tools.usage.reads, async (db) => {
        const scope = buildTelemetryScope({
          from: '2026-09-01T12:00:00Z',
          until: '2026-09-01T13:00:00Z',
        });

        const result =
          await sql`explain query plan select * from ${sql.table(table)} where ${scope}`.execute(
            db,
          );

        return result.rows;
      }),
    sendTurn: async (at: string, cost: string, model?: string) => {
      const body = buildLogsExport('codex', { 'atc.session.id': 'tide' }, [
        {
          'event.name': 'codex.turn_cost',
          'event.timestamp': at,
          'turn.id': 'turn-shell',
          'conversation.id': 'shell',
          'usage.estimated_usd': cost,
          ...(model === undefined ? {} : { model }),
        },
      ]);

      const facts = readOtlpFacts(body, { products, sessionAttribute: 'atc.session.id' }).facts;

      await store.apply(telemetrySource, facts, { sender: senders.bay });
    },
    usage: (sender?: string, selection?: Period, after?: string | null) =>
      store.reader.withConsumers(tools.usage.reads, (db) =>
        tools.usage.handler({
          db,
          input: { ...(selection ?? { session }), sender, groupBy: 'model', limit: 1 },
          after,
        }),
      ),
    requests: (after?: [string, string]) =>
      store.reader.withConsumers(tools.requests.reads, (db) =>
        tools.requests.handler({
          db,
          input: { session, sender: 'bay', minimumInputTokens: 0, limit: 1 },
          after,
        }),
      ),
  };
}

test('it asks which configured sender owns a shared session ID', async () => {
  const ctx = await setupTest();

  await expect(ctx.usage()).rejects.toThrow('Choose a sender: bay, hill');
});

test('it aggregates only the chosen sender over all groups before paging', async () => {
  const ctx = await setupTest();
  const result = await ctx.usage('bay');

  expect(result).toMatchObject({
    ok: true,
    value: {
      output: { sender: 'bay', requests: 2, inputTokens: 200, knownRequestUsd: 1, turnUsd: null },
      total: 2,
      rows: [{ key: 'kite' }, { key: 'tern' }],
    },
  });
});

test.each(['telemetry_model_request', 'telemetry_turn_cost'])(
  'it searches the time index of %s for a bounded report',
  async (table) => {
    const ctx = await setupTest();
    const result = await ctx.plan(table);

    expect(result).toStrictEqual({
      ok: true,
      value: [
        expect.objectContaining({
          detail: expect.stringContaining(`USING INDEX ${table}_at_idx (at>=? AND at<?)`),
        }),
      ],
    });
  },
);

test('it includes the first instant across UTC precisions', async () => {
  const ctx = await setupTest();

  await ctx.sendTurn('2026-09-01T12:12:00.000Z', '0.25');

  const period = await ctx.usage('bay', {
    from: '2026-09-01T12:12:00Z',
    until: '2026-09-01T12:12:00.000000001Z',
  });

  const output = period.ok ? period.value.output : period;

  expect(output).toStrictEqual({
    sender: 'bay',
    requests: 2,
    inputTokens: 200,
    outputTokens: 6,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    knownRequestUsd: 1,
    unpricedRequests: 0,
    turnUsd: 0.25,
  });
});

test('it excludes the end instant across UTC precisions', async () => {
  const ctx = await setupTest();

  const before = ctx.usage('bay', {
    from: '2026-09-01T12:11:59.999Z',
    until: '2026-09-01T12:12:00Z',
  });

  await expect(before).rejects.toThrow('No data from configured senders');
});

test('it resumes the groups after the last one sent, with the same totals', async () => {
  const ctx = await setupTest();
  const result = await ctx.usage('bay', undefined, 'kite');

  expect(result).toStrictEqual({
    ok: true,
    value: {
      output: {
        sender: 'bay',
        requests: 2,
        inputTokens: 200,
        outputTokens: 6,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        knownRequestUsd: 1,
        unpricedRequests: 0,
        turnUsd: null,
      },
      total: 2,
      rows: [
        {
          key: 'tern',
          item: {
            group: 'tern',
            requests: 1,
            inputTokens: 100,
            outputTokens: 3,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            knownRequestUsd: 0.5,
            unpricedRequests: 0,
            turnUsd: null,
          },
        },
      ],
    },
  });
});

test('it lists the group with no name after the named ones', async () => {
  const ctx = await setupTest();

  await ctx.sendTurn('2026-09-01T12:12:00.000Z', '0.25');

  const result = await ctx.usage('bay', undefined, 'tern');

  expect(result).toStrictEqual({
    ok: true,
    value: {
      output: {
        sender: 'bay',
        requests: 2,
        inputTokens: 200,
        outputTokens: 6,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        knownRequestUsd: 1,
        unpricedRequests: 0,
        turnUsd: 0.25,
      },
      total: 3,
      rows: [
        {
          key: null,
          item: {
            group: null,
            requests: 0,
            inputTokens: 0,
            outputTokens: 0,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            knownRequestUsd: 0,
            unpricedRequests: 0,
            turnUsd: 0.25,
          },
        },
      ],
    },
  });
});

test('it ends the pages after the group with no name', async () => {
  const ctx = await setupTest();

  await ctx.sendTurn('2026-09-01T12:12:00.000Z', '0.25');

  const result = await ctx.usage('bay', undefined, null);

  expect(result).toStrictEqual({
    ok: true,
    value: {
      output: {
        sender: 'bay',
        requests: 2,
        inputTokens: 200,
        outputTokens: 6,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        knownRequestUsd: 1,
        unpricedRequests: 0,
        turnUsd: 0.25,
      },
      total: 3,
      rows: [],
    },
  });
});

test('it resumes in the order of the pages for a name outside the basic characters', async () => {
  const ctx = await setupTest();

  await ctx.sendTurn('2026-09-01T12:12:00.000Z', '0.25', '\u{10000}');

  const result = await ctx.usage('bay', undefined, '\u{E000}');

  expect(result).toStrictEqual({
    ok: true,
    value: {
      output: {
        sender: 'bay',
        requests: 2,
        inputTokens: 200,
        outputTokens: 6,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        knownRequestUsd: 1,
        unpricedRequests: 0,
        turnUsd: 0.25,
      },
      total: 3,
      rows: [
        {
          key: '\u{10000}',
          item: {
            group: '\u{10000}',
            requests: 0,
            inputTokens: 0,
            outputTokens: 0,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            knownRequestUsd: 0,
            unpricedRequests: 0,
            turnUsd: 0.25,
          },
        },
      ],
    },
  });
});

test('it adds the turn costs of a model to its requests', async () => {
  const ctx = await setupTest();

  await ctx.sendTurn('2026-09-01T12:12:00.000Z', '0.25', 'tern');

  const result = await ctx.usage('bay', undefined, 'kite');

  expect(result).toStrictEqual({
    ok: true,
    value: {
      output: {
        sender: 'bay',
        requests: 2,
        inputTokens: 200,
        outputTokens: 6,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        knownRequestUsd: 1,
        unpricedRequests: 0,
        turnUsd: 0.25,
      },
      total: 2,
      rows: [
        {
          key: 'tern',
          item: {
            group: 'tern',
            requests: 1,
            inputTokens: 100,
            outputTokens: 3,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            knownRequestUsd: 0.5,
            unpricedRequests: 0,
            turnUsd: 0.25,
          },
        },
      ],
    },
  });
});

test('it resumes requests with equal timestamps by ID', async () => {
  const ctx = await setupTest();

  const after: [string, string] = [
    '2026-09-01T12:12:00.000Z',
    'telemetry:model_request:claude_code.api_request:bay-kite',
  ];

  const result = await ctx.requests(after);

  expect(result).toMatchObject({
    ok: true,
    value: { total: 2, rows: [{ item: { model: 'tern' } }] },
  });
});
