import { createLogger } from '@pepys/kit';
import type { CheckedDeployment, Logger, SenderProof } from '@pepys/kit';
import type { Clock } from '@zgeoff/std';
import type { FactLog } from '../fact-log/fact-log.ts';
import { makeBatchAppender } from '../fact-log/make-batch-appender.ts';
import { makePullRunner } from '../pull/make-pull-runner.ts';
import type { PullRunner } from '../pull/make-pull-runner.ts';
import type { IngestFetch } from '../types.ts';
import { buildFailureAnswer } from './answers/build-failure-answer.ts';
import { makeIgnoredRouteHandler, makeReceiveHandler } from './make-receive-handler.ts';
import type { ReceiveDependencies } from './make-receive-handler.ts';
import { createRecentBodies } from './recent-bodies/create-recent-bodies.ts';
import { createResyncMarks } from './resync-marks/create-resync-marks.ts';
import type { ResyncMarks } from './resync-marks/create-resync-marks.ts';
import type { StreamTurns } from './write-batch.ts';

export interface IngestOptions {
  deployment: CheckedDeployment;

  // One value per `check.secretEnv` and per name in a pull path's `env`. A missing or empty secret
  // refuses every delivery.
  secrets: Readonly<Record<string, string>>;
  log: FactLog;
  senderProof: SenderProof;
  appendRetry: { maxAttempts: number; retryDelayMs: number };
  clock: Clock;

  // the `fetch` that a source's pulls send every call to an outside API through
  fetch: IngestFetch;

  // Defaults to a logger that writes to stderr. A source's `read` and `pull` get it as `log`.
  logger?: Logger | undefined;
}

export interface Ingest {
  // every receive route of the deployment; any other path answers 404
  handleRequest: (request: Request) => Promise<Response>;

  // what a source's resync pull reads
  resyncMarks: ResyncMarks;

  // one run of a pull path of the deployment, with its batch stored
  runPull: PullRunner;
}

const recentBodyCapacity = 10_000;
const recentBodyMaxAgeMs = 3_600_000;

// The receive routes of a deployment over a given log, as one fetch function with no listener.
export function createIngest(options: IngestOptions): Ingest {
  const logger = options.logger ?? createLogger(process.stderr);
  const append = makeBatchAppender({ log: options.log, logger, ...options.appendRetry });

  const turns: StreamTurns = new Map();

  const resync = createResyncMarks({ capacity: recentBodyCapacity });

  const handlers = new Map<string, (request: Request) => Promise<Response>>();

  for (const source of options.deployment.sources) {
    const path = source.live;

    if (path?.kind !== 'receive') {
      continue;
    }

    const secret = options.secrets[path.check.secretEnv] ?? '';

    const createRouteDependencies = (): ReceiveDependencies => ({
      secret,
      senderProof: options.senderProof,
      logger,
      append,
      turns,
      recentBodies: createRecentBodies({
        capacity: recentBodyCapacity,
        maxAgeMs: recentBodyMaxAgeMs,
        clock: options.clock,
      }),
      marks: source.resync === undefined ? null : resync.createSourceMarks(source.name),
    });

    handlers.set(path.route, makeReceiveHandler(source, path, createRouteDependencies()));

    for (const senderRoute of path.senderRoutes ?? []) {
      handlers.set(
        senderRoute.route,
        makeReceiveHandler(source, path, createRouteDependencies(), senderRoute),
      );
    }

    for (const route of path.ignoredRoutes ?? []) {
      handlers.set(
        route,
        makeIgnoredRouteHandler(path, { secret, senderProof: options.senderProof, logger }),
      );
    }
  }

  return {
    handleRequest: async (request) => {
      const handler = handlers.get(new URL(request.url).pathname);

      if (handler === undefined) {
        return buildFailureAnswer(404, 'not found');
      }

      const answer = await handler(request);

      return answer;
    },
    resyncMarks: resync.marks,
    runPull: makePullRunner({
      deployment: options.deployment,
      secrets: options.secrets,
      append,
      turns,
      resyncMarks: resync.marks,
      clock: options.clock,
      fetch: options.fetch,
      logger,
    }),
  };
}
