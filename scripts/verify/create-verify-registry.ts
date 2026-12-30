import { join } from 'node:path';
import { githubPullRequestConsumer } from '@pepys/source-github';
import { WringerError, createHostUploader, createWringer, local } from '@wringer/core';
import type { Wringer } from '@wringer/core';
import { db } from '@wringer/db';
import { http } from '@wringer/http';
import { mcp } from '@wringer/mcp';
import { stream } from '@wringer/stream';
import { z } from 'zod';
import { writeGithubDelivery } from '../../apps/cli/e2e/fixtures/write-github-delivery.ts';
import { buildMCPServers } from './build-mcp-servers.ts';
import { buildWebhookDeliveries } from './build-webhook-deliveries.ts';
import { localMCPClient, prodMCPClient, prodOrigin } from './constants.ts';
import { createAPIClient } from './create-api-client.ts';
import { createControlClient } from './create-control-client.ts';
import { checkAnswers } from './doctor/check-answers.ts';
import { checkAPI } from './doctor/check-api.ts';
import { checkContainers } from './doctor/check-containers.ts';
import { checkHost } from './doctor/check-host.ts';
import { checkMCPDoor } from './doctor/check-mcp-door.ts';
import { checkMCPSignIn } from './doctor/check-mcp-sign-in.ts';
import { createLocalMCPClient } from './local/create-local-mcp-client.ts';
import { parseRunEndpoints } from './parse-run-endpoints.ts';
import { readConsumerProgress } from './read-consumer-progress.ts';
import { readStreamReads } from './read-stream-reads.ts';
import { waitForCaughtUp } from './wait-for-caught-up.ts';
import { writeTelemetryExport } from './write-telemetry-export.ts';
import { writeVoyage } from './write-voyage.ts';

const noInput = z.strictObject({});
const projectSchema = z.strictObject({ project: z.string() });
const answeredURLSchema = z.strictObject({ url: z.string() });
const apiAnsweredSchema = z.strictObject({ answered: z.string() });

const hostStateSchema = z.strictObject({
  host: z.string(),
  starts: z.number().int(),
});

const timeSchema = z.iso.datetime();

const entityIDText = z
  .string()
  .regex(/^[a-z]+:[a-z_]+:.+$/u, 'Write an entity ID as <source>:<kind>:<id>.');

const progressSchema = z.strictObject({
  consumer: z.string(),
  stream: z.string(),
  appliedThrough: z.number().int().nullable(),
  tail: z.number().int(),
});

const modelRequestSchema = z.strictObject({
  id: z.string().min(1),
  model: z.string().min(1),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  cacheReadTokens: z.number().int().min(0).default(0),
  cacheCreationTokens: z.number().int().min(0).default(0),
  costUsd: z.number().min(0).optional(),
  at: timeSchema,
});

const sentSchema = z.strictObject({
  sent: z.number().int(),
  deliveries: z.array(z.string()),
});

const caughtUpSchema = z.strictObject({
  consumers: z.array(z.string()),
  waitedMs: z.number().int(),
});

const hostReadSchema = z.strictObject({
  at: z.string(),
  seqNum: z.number().int(),
  count: z.number().int(),
});

const hostReadsSchema = z.strictObject({ reads: z.array(hostReadSchema) });
const deliveriesSchema = z.object({ deliveries: z.array(z.unknown()) });
const requestsSchema = z.object({ requests: z.array(z.unknown()) });
const pullRequestStream = 'facts.github.pull_request';
const launcherPath = join(import.meta.dir, 'local', 'run-local-stack.ts');
const storeSqlitePath = join(import.meta.dir, 'local', 'run-store-sqlite.ts');

// The host stops and starts within seconds; the first start compiles each consumer module.
const hostCheckTimeoutMs = 110_000;

// The registry's name is not `pepys`: gunshi reads a command group named like the program as the
// program itself.
export function createVerifyRegistry(): Wringer {
  return createWringer({ name: 'pepys-verify' })
    .use(http({}))
    .use(db({}))
    .use(stream({}))
    .use(mcp({}))
    .hook(
      'upload',
      createHostUploader({
        urlEnv: 'CLOUD_FILES_URL',
        tokenEnv: 'CLOUD_FILES_TOKEN',
      }),
    )
    .target('local', {
      mode: 'launch',
      access: 'read-write',
      evidence: 'upload',
      host: local(),
      launch: (ctx) => ({
        // the ONNX runtime reads this from the environment a process starts with
        command: [
          'env',
          'ORT_DISABLE_TELEMETRY=1',
          process.execPath,
          launcherPath,
          ctx.runDirectory,
          createLocalMCPClient(),
        ],
        ready: (line) => (line['event'] === 'ready' ? parseRunEndpoints(line) : null),
      }),
      drivers: {
        mcp: (ctx) => buildMCPServers(parseRunEndpoints(ctx.endpoints).mcp, localMCPClient),

        // Every call goes to the API's oRPC routes, which POST each call and only read, so a read
        // command and a doctor check may send them.
        http: () => ({
          endpoint: 'api',
          healthPath: '/rpc',
          readOnly: { allow: [{ method: 'POST', path: '/rpc/*' }] },
        }),

        // sqlite3 cannot read the host's files, so the db driver runs a stand-in on a copy
        db: (ctx) => ({
          via: 'exec',
          dialect: 'sqlite',
          database: join(parseRunEndpoints(ctx.endpoints).store, githubPullRequestConsumer.name),
          program: [process.execPath, storeSqlitePath],
        }),

        // s2-lite logs each read with its start, `seq_num`, which shows where the host resumed
        stream: (ctx) => {
          const run = parseRunEndpoints(ctx.endpoints);

          return {
            sources: {
              host: { file: run.hostLog },
              s2: {
                command: ['docker', 'logs', '--follow', `${run.project}-s2-lite-1`],
              },
            },
          };
        },
      },
    })
    .target('prod', {
      mode: 'attach',
      access: 'read-only',
      refusalHint:
        'prod is the deployed pepys, and it is read-only. Leave the write undone, record no verdict there, and report the write you needed in your reply.',
      host: local(),
      endpoints: () => ({ mcp: prodOrigin }),
      drivers: { mcp: () => buildMCPServers(prodOrigin, prodMCPClient) },
    })
    .action({
      name: 'send-webhook',
      summary:
        'Send a signed GitHub delivery to ingest: a pull request opened (--count opens that many from --number up), reviewed, merged, commented on, annotated on a line or its line thread resolved, an issue filed or commented on (discussed), a release published, or a workflow run of Acme/Harbour finished (--number is its run number)',
      effect: 'write',
      targets: ['local'],
      input: z.strictObject({
        event: z.enum([
          'opened',
          'reviewed',
          'merged',
          'released',
          'ran',
          'filed',
          'commented',
          'discussed',
          'annotated',
          'resolved',
        ]),
        number: z.number().int().min(1).max(9999).optional(),
        title: z.string().min(1).optional(),
        tag: z
          .string()
          .regex(/^v\d+\.\d+\.\d+$/u, 'Write a tag as v<major>.<minor>.<patch>.')
          .optional(),
        conclusion: z.string().min(1).optional(),
        branch: z.string().min(1).optional(),
        at: timeSchema,
        count: z.number().int().min(1).max(200).default(1),
      }),
      data: sentSchema,
      run: async (input, ctx) => {
        const built = buildWebhookDeliveries(input);

        if (!built.ok) {
          throw new WringerError('usage', { message: built.message });
        }

        const run = parseRunEndpoints(ctx.endpoints);

        const webhookURL = new URL('/webhook/github', run.ingest).href;

        for (const delivery of built.deliveries) {
          await writeGithubDelivery(webhookURL, delivery);
        }

        return {
          sent: built.deliveries.length,
          deliveries: built.deliveries.map((delivery) => delivery.deliveryID),
        };
      },
    })
    .action({
      name: 'send-telemetry',
      summary:
        "Send one OTLP logs export that holds a Claude Code model request per entry of --requests in --session, proven by the run's identity issuer",
      effect: 'write',
      targets: ['local'],
      input: z.strictObject({
        session: z.string().min(1),
        requests: z.array(modelRequestSchema).min(1).max(20),
      }),
      data: z.strictObject({
        session: z.string(),
        issuer: z.string(),
        subject: z.string(),
      }),
      run: (input, ctx) => writeTelemetryExport(parseRunEndpoints(ctx.endpoints), input),
    })
    .action({
      name: 'send-voyage',
      summary:
        'Send a signed logbook fact batch: one voyage that cites the pull request with the number --cites',
      effect: 'write',
      targets: ['local'],
      input: z.strictObject({
        voyage: z.string().regex(/^[a-z0-9-]+$/u, 'Name a voyage in lowercase, such as v-31.'),
        title: z.string().min(1),
        cites: z.number().int().min(1).max(9999),
        at: timeSchema,
      }),
      data: z.strictObject({ voyage: z.string() }),
      run: (input, ctx) => writeVoyage(parseRunEndpoints(ctx.endpoints).ingest, input),
    })
    .action({
      name: 'stop-host',
      summary:
        "Stop the host with SIGTERM, leaving ingest and the API running, and report the pull request consumer's saved offset",
      effect: 'write',
      targets: ['local'],
      input: noInput,
      data: z.strictObject({
        host: z.enum(['running', 'stopped']),
        exitCode: z.number().int().nullable(),
        progress: progressSchema,
      }),
      run: async (_input, ctx) => {
        const run = parseRunEndpoints(ctx.endpoints);

        const stopped = await createControlClient(run.control).stopHost();

        const progress = await readConsumerProgress(
          run,
          githubPullRequestConsumer,
          pullRequestStream,
        );

        return { ...stopped, progress };
      },
    })
    .action({
      name: 'start-host',
      summary:
        "Start the host again with `run --up`, and report the pull request consumer's saved offset it resumes after",
      effect: 'write',
      targets: ['local'],
      input: noInput,
      data: z.strictObject({
        host: z.enum(['running', 'stopped']),
        starts: z.number().int(),
        progress: progressSchema,
      }),
      run: async (_input, ctx) => {
        const run = parseRunEndpoints(ctx.endpoints);

        const progress = await readConsumerProgress(
          run,
          githubPullRequestConsumer,
          pullRequestStream,
        );

        const started = await createControlClient(run.control).startHost();

        return { ...started, progress };
      },
    })
    .command({
      path: ['caught-up'],
      summary:
        'Wait until the pull request, release, voyage, telemetry and ledger consumers have applied every fact on their streams, up to --wait-ms',
      effect: 'read',
      args: z.strictObject({
        waitMs: z.number().int().min(1000).max(110_000).default(30_000),
      }),
      data: caughtUpSchema,
      timeoutMs: 120_000,
      run: (args, ctx) => waitForCaughtUp(parseRunEndpoints(ctx.endpoints), args.waitMs),
    })
    .command({
      path: ['host-reads'],
      summary:
        "List the host's reads of one fact stream since `use`, each with the offset it starts at, from s2-lite's log",
      effect: 'read',
      args: z.strictObject({
        stream: z.string().regex(/^facts\.[a-z_.]+$/u, 'Name a fact stream.'),
      }),
      data: hostReadsSchema,
      run: (args, ctx) => readStreamReads(ctx.drivers.stream, args.stream),
    })
    .command({
      path: ['query', 'delivery'],
      summary:
        'Call github_pull_request_delivery for one pull request and one environment, through the API',
      effect: 'read',
      args: z.strictObject({
        pullRequest: entityIDText,
        environment: z.string().min(1),
      }),
      data: deliveriesSchema,
      run: (args, ctx) => {
        const api = createAPIClient(ctx.drivers.http);

        return api.github_pull_request_delivery({
          pullRequests: [args.pullRequest],
          environment: args.environment,
        });
      },
    })
    .command({
      path: ['query', 'session-requests'],
      summary:
        'Call telemetry_session_model_requests for one session and the sender that proved it, through the API',
      effect: 'read',
      args: z.strictObject({
        session: entityIDText,
        issuer: z.string().min(1),
        subject: z.string().min(1),
      }),
      data: requestsSchema,
      run: (args, ctx) => createAPIClient(ctx.drivers.http).telemetry_session_model_requests(args),
    })
    .command({
      path: ['query', 'entity'],
      summary: 'Call get_entity for an entity ID or an alias, through the API',
      effect: 'read',
      args: z.strictObject({ id: z.string().min(1) }),
      data: z.unknown(),
      run: (args, ctx) => createAPIClient(ctx.drivers.http).get_entity({ id: args.id }),
    })
    .command({
      path: ['query', 'neighbourhood'],
      summary: 'Call neighbourhood from an entity ID, one link deep, through the API',
      effect: 'read',
      args: z.strictObject({ id: entityIDText }),
      data: z.unknown(),
      run: (args, ctx) => createAPIClient(ctx.drivers.http).neighbourhood({ id: args.id }),
    })
    .check({
      name: 'docker',
      input: noInput,
      data: projectSchema,
      timeoutMs: 10_000,
      targets: ['local'],
      run: (_input, ctx) => checkContainers(parseRunEndpoints(ctx.endpoints)),
    })
    .check({
      name: 's2-lite',
      input: noInput,
      data: answeredURLSchema,
      timeoutMs: 5000,
      targets: ['local'],
      run: (_input, ctx) => checkAnswers(parseRunEndpoints(ctx.endpoints), 's2-lite'),
    })
    .check({
      name: 'garage',
      input: noInput,
      data: answeredURLSchema,
      timeoutMs: 5000,
      targets: ['local'],
      run: (_input, ctx) => checkAnswers(parseRunEndpoints(ctx.endpoints), 'garage'),
    })
    .check({
      name: 'ingest',
      input: noInput,
      data: answeredURLSchema,
      timeoutMs: 5000,
      targets: ['local'],
      run: (_input, ctx) => checkAnswers(parseRunEndpoints(ctx.endpoints), 'ingest'),
    })
    .check({
      name: 'api',
      input: noInput,
      data: apiAnsweredSchema,
      timeoutMs: 10_000,
      targets: ['local'],
      run: (_input, ctx) => checkAPI(ctx.drivers.http),
    })
    .check({
      name: 'host',
      input: noInput,
      data: hostStateSchema,
      timeoutMs: hostCheckTimeoutMs + 5000,
      targets: ['local'],
      run: (_input, ctx) => checkHost(parseRunEndpoints(ctx.endpoints), hostCheckTimeoutMs),
    })
    .check({
      name: 'mcp-door',
      input: noInput,
      data: answeredURLSchema,
      timeoutMs: 10_000,
      run: (_input, ctx) => checkMCPDoor(ctx.endpoints),
    })
    .check({
      name: 'mcp-sign-in',
      input: noInput,
      data: z.strictObject({ server: z.string(), tools: z.number().int() }),
      timeoutMs: 20_000,
      run: (_input, ctx) => checkMCPSignIn(ctx.drivers.mcp),
    })
    .feature(
      {
        name: 'pull-request-delivery',
        area: 'GitHub',
        summary:
          "Turn a pull request's GitHub webhooks and its release into its delivery: merge, release and deploy",
      },
      {
        name: 'workflow-status',
        area: 'GitHub',
        summary:
          "Keep each workflow's newest push and scheduled result on the default branch, and when it began to fail",
      },
      {
        name: 'session-model-requests',
        area: 'Telemetry',
        summary:
          "Store a harness's telemetry export, and list a session's model requests by sender",
      },
      {
        name: 'entity-neighbourhood',
        area: 'Queries',
        summary: 'Read any entity by its ID or an alias, and walk its links across sources',
      },
      {
        name: 'host-restart-recovery',
        area: 'Host',
        summary: 'Restart the host while facts arrive, and see it resume from its saved offset',
      },
      {
        name: 'change-feed',
        area: 'Queries',
        summary: "Follow a consumer's change log from the start and live, and see it end at a swap",
      },
      {
        name: 'mcp-queries',
        area: 'Queries',
        summary: 'Sign in to /mcp as a service client, and call the queries as tools',
      },
    )
    .build();
}
