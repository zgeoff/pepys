import { ToolInputError, defineTool } from '@pepys/kit';
import type { ConsumersDB } from '@pepys/kit';
import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import { z } from 'zod';
import { telemetryModelRequestConsumer } from '../telemetry-model-request-consumer.ts';
import { telemetryTurnCostConsumer } from '../telemetry-turn-cost-consumer.ts';

const reads = [telemetryModelRequestConsumer, telemetryTurnCostConsumer] as const;

interface Sender {
  issuer: string;
  subject: string;
}

type Senders = Readonly<Record<string, Sender>>;

const selection = z.object({
  session: z
    .string()
    .startsWith('telemetry:session:')
    .optional()
    .describe('Session ID such as telemetry:session:reef. Omit to use a time period.'),
  sender: z
    .string()
    .min(1)
    .optional()
    .describe('Configured sender name such as pier. Omit to resolve the only matching sender.'),
  from: z.iso
    .datetime()
    .optional()
    .describe('Inclusive UTC start such as 2026-06-01T00:00:00Z. Omit for the start of a session.'),
  until: z.iso
    .datetime()
    .optional()
    .describe('Exclusive UTC end such as 2026-06-02T00:00:00Z. Omit for the end of a session.'),
});

const totals = z.object({
  requests: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheCreationTokens: z.number(),
  knownRequestUsd: z.number(),
  unpricedRequests: z.number(),
  turnUsd: z.number().nullable(),
});

const group = totals.extend({ group: z.string().nullable() });
const groupRow = group.extend({ isAfter: z.number() });
const senderRow = z.looseObject({ issuer: z.string(), subject: z.string() });

const request = z.object({
  id: z.string(),
  product: z.string(),
  model: z.string(),
  at: z.string(),
  inputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheCreationTokens: z.number(),
  outputTokens: z.number(),
  costUsd: z.number().nullable(),
});

export function buildTelemetryTools(senders: Senders) {
  const narrow = 'Select one session or a smaller UTC period.';

  const usage = defineTool({
    name: 'pepys_telemetry_usage',
    description:
      'Summarises usage and recorded prices by model, product or hour. Use it to compare groups or locate a spike in a session or UTC period. Request spend excludes unpriced requests and is a lower bound when prices are missing. Turn spend is separate. Up to 20 groups appear per page.',
    guidance: { pepys_telemetry_requests: 'Use pepys_telemetry_requests for individual requests.' },
    reads,
    narrow,
    input: selection.extend({
      groupBy: z
        .enum(['model', 'product', 'hour'])
        .default('model')
        .describe('Group by model by default, product or UTC hour.'),
    }),
    output: totals.extend({ sender: z.string() }),
    page: { key: z.string().nullable(), item: group },
    handler: async (call) => {
      const input = call.input;
      const after = call.after;
      const candidates = collectCandidates(senders, input);
      const [named] = input.sender === undefined ? [] : candidates;
      const scope = buildTelemetryScope(input);

      const where =
        named === undefined
          ? scope
          : sql`${scope} and origin_issuer=${named[1].issuer} and origin_subject=${named[1].subject}`;

      const grouping =
        input.groupBy === 'hour' ? sql`substr(at,1,13)||':00:00Z'` : sql.ref(input.groupBy);

      const isAfter =
        after === undefined
          ? sql`1`
          : sql`${after} is not null and (bucket>${after} or bucket is null)`;

      // One scan answers the sender check, the totals and the page: over a week of rows, the scan is
      // nearly all of a call's time, and calls that arrive together wait for each other's scans.
      const result = await sql`with usage_rows as (
 select origin_issuer as issuer,origin_subject as subject,${grouping} as bucket,1 as requests,input_tokens,output_tokens,cache_read_tokens,cache_creation_tokens,cost_usd,case when cost_usd is null then 1 else 0 end as unpriced,null as turn_cost from telemetry_model_request where ${where}
 union all select origin_issuer,origin_subject,${grouping},0,0,0,0,0,null,0,cost_usd from telemetry_turn_cost where ${where})
 select issuer,subject,${isAfter} as "isAfter",bucket as "group",sum(requests) as "requests",sum(input_tokens) as "inputTokens",sum(output_tokens) as "outputTokens",sum(cache_read_tokens) as "cacheReadTokens",sum(cache_creation_tokens) as "cacheCreationTokens",coalesce(sum(cost_usd),0) as "knownRequestUsd",sum(unpriced) as "unpricedRequests",sum(turn_cost) as "turnUsd" from usage_rows group by issuer,subject,bucket order by bucket is null,bucket`.execute(
        call.db,
      );

      const senderRows = senderRow.array().parse(result.rows);
      const [sender, identity] = pickSender(candidates, senderRows);

      const items = groupRow
        .array()
        .parse(
          senderRows.filter(
            (row) => row.issuer === identity.issuer && row.subject === identity.subject,
          ),
        );

      return {
        output: { ...sumTotals(items), sender },
        total: items.length,
        rows: items
          .filter((row) => row.isAfter === 1)
          .slice(0, input.limit + 1)
          .map((row) => ({ item: group.parse(row), key: row.group })),
      };
    },
  });

  const requests = defineTool({
    name: 'pepys_telemetry_requests',
    description:
      'Lists individual model requests in time order, including tokens and recorded prices. Use it to inspect a spike in a session or UTC period. A null price means unknown. Each page contains up to 20 requests.',
    guidance: { pepys_telemetry_usage: 'Use pepys_telemetry_usage for totals.' },
    reads,
    narrow,
    input: selection.extend({
      model: z.string().optional().describe('Model name such as kite. Omit for all models.'),
      minimumInputTokens: z
        .number()
        .int()
        .nonnegative()
        .default(0)
        .describe('Minimum uncached input tokens, such as 1000. Defaults to zero.'),
    }),
    output: z.object({ sender: z.string() }),
    page: { key: z.tuple([z.string(), z.string()]), item: request },
    handler: async (call) => {
      const db = call.db;
      const input = call.input;
      const after = call.after;
      const requestFilter = sql`input_tokens>=${input.minimumInputTokens} ${input.model === undefined ? sql`` : sql`and model=${input.model}`}`;

      const senderResult = await readSender(db, senders, input, requestFilter);

      const sender = senderResult.sender;
      const filter = senderResult.where;

      const count =
        await sql`select count(*) as total from telemetry_model_request where ${filter}`.execute(
          db,
        );

      const result =
        await sql`select id,at,model,product,input_tokens as "inputTokens",cache_read_tokens as "cacheReadTokens",cache_creation_tokens as "cacheCreationTokens",output_tokens as "outputTokens",cost_usd as "costUsd" from telemetry_model_request where ${filter}
 ${after ? sql`and (at>${after[0]} or (at=${after[0]} and id>${after[1]}))` : sql``} order by at,id limit ${input.limit + 1}`.execute(
          db,
        );

      return {
        output: { sender },
        total: z.object({ total: z.number() }).parse(count.rows[0]).total,
        rows: request
          .array()
          .parse(result.rows)
          .map((item) => ({ item, key: [item.at, item.id] satisfies [string, string] })),
      };
    },
  });

  return { usage, requests };
}

type Candidate = readonly [name: string, identity: Sender];

function collectCandidates(senders: Senders, input: z.output<typeof selection>): Candidate[] {
  if (input.session === undefined && (input.from === undefined || input.until === undefined)) {
    throw new ToolInputError('Supply a session or both from and until in UTC.');
  }

  if (
    input.from !== undefined &&
    input.until !== undefined &&
    toTime(input.from) >= toTime(input.until)
  ) {
    throw new ToolInputError('Choose an end after the start.');
  }

  const candidates = Object.entries(senders).filter(
    ([name]) => input.sender === undefined || name === input.sender,
  );

  if (candidates.length === 0) {
    throw new ToolInputError('No configured sender matches. Check the sender name.');
  }

  return candidates;
}

function toTime(value: string) {
  return value
    .replace(/Z$/u, '')
    .replace(/(?<fraction>\.\d*?)0+$/u, '$<fraction>')
    .replace(/\.$/u, '');
}

function pickSender(candidates: readonly Candidate[], identities: readonly Sender[]): Candidate {
  const found = candidates.filter(([, identity]) =>
    identities.some((row) => row.issuer === identity.issuer && row.subject === identity.subject),
  );

  const [first] = found;

  if (!first) {
    throw new ToolInputError('No data from configured senders. Check the session or time period.');
  }

  if (found.length > 1) {
    throw new ToolInputError(`Choose a sender: ${found.map(([name]) => name).join(', ')}`);
  }

  return first;
}

type Totals = z.output<typeof totals>;

type Group = z.output<typeof group>;

function sumTotals(items: readonly Group[]): Totals {
  const sum = (pick: (item: Group) => number) =>
    items.reduce((total, item) => total + pick(item), 0);

  return {
    requests: sum((item) => item.requests),
    inputTokens: sum((item) => item.inputTokens),
    outputTokens: sum((item) => item.outputTokens),
    cacheReadTokens: sum((item) => item.cacheReadTokens),
    cacheCreationTokens: sum((item) => item.cacheCreationTokens),
    knownRequestUsd: sum((item) => item.knownRequestUsd),
    unpricedRequests: sum((item) => item.unpricedRequests),
    turnUsd: items.every((item) => item.turnUsd === null) ? null : sum((item) => item.turnUsd ?? 0),
  };
}

async function readSender(
  db: Kysely<ConsumersDB<typeof reads>>,
  senders: Senders,
  input: z.output<typeof selection>,
  requestFilter: ReturnType<typeof sql>,
) {
  const candidates = collectCandidates(senders, input);
  const scope = buildTelemetryScope(input, requestFilter);

  const matches =
    await sql`select distinct origin_issuer as issuer,origin_subject as subject from telemetry_model_request where ${scope}`.execute(
      db,
    );

  const identities = z
    .array(z.object({ issuer: z.string(), subject: z.string() }))
    .parse(matches.rows);

  const [sender, identity] = pickSender(candidates, identities);

  return {
    sender,
    where: sql`${scope} and origin_issuer=${identity.issuer} and origin_subject=${identity.subject}`,
  };
}

export function buildTelemetryScope(
  input: z.output<typeof selection>,
  requestFilter?: ReturnType<typeof sql>,
) {
  const time = sql`case when instr(at,'.')=0 then rtrim(at,'Z') else rtrim(rtrim(rtrim(at,'Z'),'0'),'.') end`;

  // Use the time index to select whole seconds, then compare fractions only in the first and last
  // second: over a week of rows, that comparison costs more than reading them. Both '.' and 'Z' sort
  // before '~', so every spelling of a second sorts below it.
  const start =
    input.from === undefined
      ? sql``
      : sql`and at >= ${input.from.slice(0, 19)} and (at >= ${`${input.from.slice(0, 19)}~`} or ${time} >= ${toTime(input.from)})`;

  const end =
    input.until === undefined
      ? sql``
      : sql`and at < ${`${input.until.slice(0, 19)}~`} and (at < ${input.until.slice(0, 19)} or ${time} < ${toTime(input.until)})`;

  return sql`1=1 ${input.session === undefined ? sql`` : sql`and session_id=${input.session}`} ${start} ${end} ${requestFilter ? sql`and ${requestFilter}` : sql``}`;
}
