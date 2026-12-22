import { serveAPI } from '@pepys/api';
import { serveIngest } from '@pepys/ingest';
import type { Deployment } from '@pepys/kit';
import { ignoreRejection } from '@zgeoff/std';
import type { Clock } from '@zgeoff/std';
import { createActor, toPromise } from 'xstate';
import type { Actor } from 'xstate';
import type { CommandEnvironment, CommandRunner } from '../commands/command-runner.ts';
import { loadBuildFile } from '../utils/load-build-file.ts';
import { pickHostBinary } from './pick-host-binary.ts';
import { pickStartDeployment } from './pick-start-deployment.ts';
import { startHost } from './start-host.ts';
import { startMachine } from './start-machine.ts';
import type { StartedPart } from './started-part.ts';

export interface StartDependencies {
  commands: CommandRunner;
  environment: CommandEnvironment;
  fetch: (request: Request) => Promise<Response>;
  clock: Clock;
  stderr: { write: (text: string) => unknown };
}

export interface StartOptions {
  file: string;
}

// Returns the exit code. Ingest and the API start first, and the host last, so a part that refuses
// to start leaves no host running. A stop signal during load or startup cancels it at once and
// stops every part already started.
export async function runStart(
  dependencies: StartDependencies,
  options: StartOptions,
): Promise<number> {
  const stopRequest = createStopRequest();

  try {
    return await runParts(dependencies, options, stopRequest);
  } finally {
    stopRequest.remove();
  }
}

interface StopRequest {
  isRequested: () => boolean;
  requested: Promise<void>;

  // aborts on the first request
  signal: AbortSignal;

  // runs now if a stop was requested already, and on the next request otherwise
  onRequest: (listener: () => void) => void;
  remove: () => void;
}

function createStopRequest(): StopRequest {
  let isRequested = false;
  const requested = Promise.withResolvers<void>();

  const stopping = new AbortController();

  let listener: (() => void) | null = null;

  const onSignal = (): void => {
    isRequested = true;

    requested.resolve();
    stopping.abort();
    listener?.();
  };

  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  return {
    isRequested: () => isRequested,
    requested: requested.promise,
    signal: stopping.signal,
    onRequest: (next) => {
      listener = next;

      if (isRequested) {
        next();
      }
    },
    remove: () => {
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
    },
  };
}

interface PartContext {
  deployment: Deployment;
  dependencies: StartDependencies;
  hostBinary: string;

  // aborts when a stop is requested
  stopSignal: AbortSignal;
}

const startOrder = [startIngest, startAPI, startHostPart];

async function runParts(
  dependencies: StartDependencies,
  options: StartOptions,
  stopRequest: StopRequest,
): Promise<number> {
  const host = pickHostBinary(dependencies.environment);

  if (!host.ok) {
    dependencies.stderr.write(`${host.failure}\n`);

    return 1;
  }

  const loading = await runUntilStop(loadBuildFile(options.file), stopRequest);

  if (loading.isStopped) {
    return 0;
  }

  const loaded = loading.value;
  const deployment = pickStartDeployment(loaded);

  if (!deployment.ok) {
    dependencies.stderr.write(`${deployment.failure}\n`);

    return 1;
  }

  const context: PartContext = {
    deployment: deployment.value,
    dependencies,
    hostBinary: host.value,
    stopSignal: stopRequest.signal,
  };

  const started: StartedPart[] = [];

  try {
    for (const startPart of startOrder) {
      if (stopRequest.isRequested()) {
        break;
      }

      const starting = startPart(context);

      const result = await runUntilStop(starting, stopRequest);

      if (result.isStopped) {
        ignoreRejection(stopLateStarter(starting), 'it catches every failure of the late part');
        break;
      }

      started.push(result.value);
    }
  } catch (error) {
    dependencies.stderr.write(`pepys start: a part failed to start: ${String(error)}\n`);

    await stopParts(started);

    return 1;
  }

  if (stopRequest.isRequested() && started.length < startOrder.length) {
    const isClean = await stopParts(started);

    return isClean ? 0 : 1;
  }

  return superviseParts(started, stopRequest, dependencies.stderr);
}

type StopRace<T> = { isStopped: true } | { isStopped: false; value: T };

// The work keeps going after a stop, so the caller owns what it leaves behind.
function runUntilStop<T>(work: Promise<T>, stopRequest: StopRequest): Promise<StopRace<T>> {
  return Promise.race([waitForWork(work), waitForStop<T>(stopRequest)]);
}

async function waitForWork<T>(work: Promise<T>): Promise<StopRace<T>> {
  return { isStopped: false, value: await work };
}

async function waitForStop<T>(stopRequest: StopRequest): Promise<StopRace<T>> {
  await stopRequest.requested;

  return { isStopped: true };
}

// Ingest and the API run in this process, so this process owns the stop signals.
async function startIngest(context: PartContext): Promise<StartedPart> {
  const stop = await serveIngest({
    deployment: context.deployment,
    environment: context.dependencies.environment,
    clock: context.dependencies.clock,
    fetch: context.dependencies.fetch,
    exitOnSignal: false,
    signal: context.stopSignal,
  });

  return { name: 'ingest', stop: () => stopInProcess(stop) };
}

async function stopInProcess(stop: () => Promise<void>): Promise<boolean> {
  await stop();

  return true;
}

async function startAPI(context: PartContext): Promise<StartedPart> {
  const stop = await serveAPI({
    deployment: context.deployment,
    environment: context.dependencies.environment,
    exitOnSignal: false,
  });

  return { name: 'api', stop: () => stopInProcess(stop) };
}

function startHostPart(context: PartContext): Promise<StartedPart> {
  return Promise.resolve(
    startHost({
      commands: context.dependencies.commands,
      hostBinary: context.hostBinary,
      environment: context.dependencies.environment,
    }),
  );
}

// A part that was still starting when the stop came stops as soon as it is up.
async function stopLateStarter(starting: Promise<StartedPart>): Promise<void> {
  try {
    const part = await starting;

    await part.stop();
  } catch {
    // the part never came up, so there is nothing to stop
  }
}

// Stops every part, whether or not another part's stop fails.
async function stopParts(parts: readonly StartedPart[]): Promise<boolean> {
  const results = await Promise.allSettled(parts.map((part) => part.stop()));

  return results.every((result) => result.status === 'fulfilled' && result.value);
}

function superviseParts(
  parts: readonly StartedPart[],
  stopRequest: StopRequest,
  stderr: StartDependencies['stderr'],
): Promise<number> {
  const actor = createActor(startMachine, { input: { stopParts: () => stopParts(parts) } });

  for (const part of parts) {
    ignoreRejection(
      watchPart(actor, part, stderr),
      'it rejects only when other code reaps the child, and none does',
    );
  }

  actor.start();

  stopRequest.onRequest(() => {
    actor.send({ type: 'signal' });
  });

  return toPromise(actor);
}

async function watchPart(
  actor: Actor<typeof startMachine>,
  part: StartedPart,
  stderr: StartDependencies['stderr'],
): Promise<void> {
  if (part.ended === undefined) {
    return;
  }

  const line = await part.ended;

  // a part that ends because this process stopped it is no news
  if (actor.getSnapshot().matches('running')) {
    try {
      stderr.write(`pepys start: ${part.name} ${line}\n`);
    } finally {
      actor.send({ type: 'part-ended' });
    }
  }
}
