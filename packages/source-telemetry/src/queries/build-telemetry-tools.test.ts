import { expect, onTestFinished, test } from 'bun:test';
import { createTestStore } from '@pepys/testing';
import { readOtlpFacts } from '../otlp/read-otlp-facts.ts';
import { products } from '../products/products.ts';
import { telemetryPlugin, telemetrySource } from '../telemetry-plugin.ts';
import { buildLogsExport } from '../test-utils/build-logs-export.ts';
import { buildTelemetryTools } from './build-telemetry-tools.ts';

async function setupTest() {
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
    usage: (sender?: string) =>
      store.reader.withConsumers(tools.usage.reads, (db) =>
        tools.usage.handler({
          db,
          input: { session, sender, groupBy: 'model', limit: 1 },
          after: undefined,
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
