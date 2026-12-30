import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { checkDeployment } from '@pepys/kit';
import type { Deployment } from '@pepys/kit';
import { makeShutdownHandler } from '@pepys/schema';
import { ignoreRejection, systemClock } from '@zgeoff/std';
import type { Clock } from '@zgeoff/std';
import { match } from 'ts-pattern';
import { checkMCPTools } from '../app/check-mcp-tools.ts';
import { createApp } from '../app/create-app.ts';
import { readAPIConfig } from '../config/read-api-config.ts';
import type { APIConfig, MCPConfig } from '../config/read-api-config.ts';
import { readNativeVariable } from '../config/read-native-variable.ts';
import { startLeafEncoder } from '../encoder/leaf-ir/start-leaf-encoder.ts';
import type { FeedRuntime } from '../feeds/types.ts';
import { runClients } from '../oauth/admin/run-clients.ts';
import { runGrants } from '../oauth/admin/run-grants.ts';
import { runPasskeys } from '../oauth/admin/run-passkeys.ts';
import { startMCPHTTPServer } from '../oauth/http/start-mcp-http-server.ts';
import { buildQueryContext } from '../queries/build-query-context.ts';
import type { QueryContext } from '../queries/types.ts';
import { startSearchIndex } from '../search-index/start-search-index.ts';
import type { SearchIndex } from '../search-index/start-search-index.ts';
import { createStoreReader } from '../store-reader/create-store-reader.ts';
import { createMCPRouter } from '../tools/create-mcp-router.ts';
import { parseAPIArguments } from './parse-api-arguments.ts';
import type { APICommand } from './parse-api-arguments.ts';

interface ServeAPIOptions {
  deployment: Deployment;
  environment: Readonly<Record<string, string | undefined>>;

  // absent or empty: serve; otherwise an admin command, such as `passkeys enroll`
  argv?: readonly string[];

  // false leaves SIGINT and SIGTERM to the caller, who stops the API through the returned function
  exitOnSignal?: boolean;

  // the clock of the feeds' one-second check and keep-alive, and of the search index's passes; the
  // system clock when left out
  clock?: Clock;
}

// The API process of a deployment, or one admin command on the OAuth server's database. It exits
// 2 on bad arguments, and 1 on a failed deployment check, a bad variable or a failed start.
export async function serveAPI(options: ServeAPIOptions): Promise<() => Promise<void>> {
  const parsed = parseAPIArguments(options.argv ?? []);

  if (!parsed.ok) {
    console.error(parsed.failure);
    process.exit(2);
  }

  const command = parsed.value;

  if (command.kind !== 'serve') {
    try {
      await runAdminCommand(command, options.environment);
    } catch (error) {
      console.error(`${command.kind} failed`, error);
      process.exit(1);
    }

    return async () => {};
  }

  const checked = checkDeployment(options.deployment);

  if (!checked.ok) {
    console.error('the deployment fails its check', JSON.stringify(checked.failure));
    process.exit(1);
  }

  const config = readAPIConfig(options.environment);

  if (!config.ok) {
    console.error(config.failure.join('\n'));
    process.exit(1);
  }

  const store = createStoreReader({ storeDirectory: config.value.storeDirectory });

  const stopFeeds = new AbortController();

  const context = buildQueryContext(store, checked.value);

  const feeds: FeedRuntime = {
    clock: options.clock ?? systemClock,
    stopped: stopFeeds.signal,
  };

  let stopServer: () => Promise<void>;
  let searchIndex: SearchIndex | null;

  try {
    searchIndex = await startSimilarSearch(context, config.value, feeds.clock);

    context.search = searchIndex;

    stopServer = await startServer(context, config.value, feeds);
  } catch (error) {
    console.error('the api failed to start', error);
    process.exit(1);
  }

  // a live feed read ends first, or the server would wait for it
  const stop = async (): Promise<void> => {
    stopFeeds.abort();

    await stopServer();

    // the index reads the store until its batch in flight ends
    await searchIndex?.stop();
    await store.close();
  };

  if (options.exitOnSignal === false) {
    return stop;
  }

  const shutdown = makeShutdownHandler({
    stop,
    logError,
    exit: (code) => process.exit(code),
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      ignoreRejection(shutdown(), 'it logs a failed stop and exits 1');
    });
  }

  return stop;
}

type AdminCommand = Exclude<APICommand, { kind: 'serve' }>;

const AUTH_DB_FILE = 'mcp-auth.db';

function runAdminCommand(
  command: AdminCommand,
  environment: ServeAPIOptions['environment'],
): Promise<void> {
  const authDirectory = environment['PEPYS_AUTH_DIR'] ?? '';

  if (authDirectory === '') {
    console.error(`PEPYS_AUTH_DIR is not set, and ${command.kind} needs it`);
    process.exit(1);
  }

  const dbPath = join(authDirectory, AUTH_DB_FILE);

  return match(command)
    .with({ kind: 'passkeys' }, (passkeys) =>
      runPasskeys(passkeys.action, { dbPath, command: 'passkeys' }),
    )
    .with({ kind: 'clients' }, (clients) =>
      runClients(clients.action, { dbPath, command: 'clients' }),
    )
    .with({ kind: 'grants' }, (grants) => runGrants(grants.revoke, { dbPath, command: 'grants' }))
    .exhaustive();
}

// Null when PEPYS_SEARCH_MODEL_DIR is unset: no runtime loads and no index is kept.
async function startSimilarSearch(
  context: QueryContext,
  config: APIConfig,
  clock: Clock,
): Promise<SearchIndex | null> {
  if (config.searchModelDirectory === null) {
    return null;
  }

  // the config check reads what JavaScript sees, and the runtime reads the native environment
  if (readNativeVariable('ORT_DISABLE_TELEMETRY') !== '1') {
    throw new Error(
      'ORT_DISABLE_TELEMETRY is not 1 in the environment that started the process, and PEPYS_SEARCH_MODEL_DIR needs it',
    );
  }

  const encoder = await startLeafEncoder(config.searchModelDirectory);

  if (!encoder.ok) {
    throw new Error(encoder.failure);
  }

  const index = await startSearchIndex({
    store: context.store,
    deployment: context.deployment,
    encoder: encoder.value,
    storeDirectory: config.storeDirectory,
    clock,
    logError,
  });

  if (!index.ok) {
    throw new Error(index.failure);
  }

  return index.value;
}

function logError(message: string, error: unknown): void {
  console.error(message, error);
}

async function startServer(
  context: QueryContext,
  config: APIConfig,
  feeds: FeedRuntime,
): Promise<() => Promise<void>> {
  await checkMCPTools(createMCPRouter(context), context);

  if (config.mcp === null) {
    const app = createApp(context, { logError, oauth: null, feeds });

    app.listen({ hostname: config.host, port: config.port });
    console.log(`api listening on ${config.host}:${app.server?.port}`);

    return async () => {
      await app.stop();
    };
  }

  const server = await startOAuthServer(context, config, config.mcp, feeds);

  console.log(`api listening on ${server.listening}, serving /mcp at ${server.origin}/mcp`);

  return () => server.stop();
}

function startOAuthServer(
  context: QueryContext,
  config: APIConfig,
  mcp: MCPConfig,
  feeds: FeedRuntime,
) {
  mkdirSync(mcp.authDirectory, { recursive: true });

  return startMCPHTTPServer({
    host: config.host,
    port: config.port,
    publicURL: mcp.publicURL,
    allowedHosts: mcp.allowedHosts,
    trustForwardedFrom: mcp.trustForwardedFrom,
    dbPath: join(mcp.authDirectory, AUTH_DB_FILE),
    keepOpen: (request) => new URL(request.url).pathname.startsWith('/rpc/feeds/'),
    serviceTokensFile: mcp.serviceTokensFile,
    createServedApp: (oauth) => createApp(context, { logError, oauth, feeds }),

    // A log shipper matches the `pepys security ` prefix of these lines.
    printSecurity: (line) => {
      console.error(line);
    },
  });
}
