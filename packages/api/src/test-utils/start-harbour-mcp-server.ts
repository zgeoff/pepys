import { checkDeployment, defineDeployment } from '@pepys/kit';
import { createTestStore } from '@pepys/testing';
import { registerTestCleanup } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { createApp } from '../app/create-app.ts';
import { startMCPHTTPServer } from '../oauth/http/start-mcp-http-server.ts';
import { buildQueryContext } from '../queries/build-query-context.ts';
import { harbourPlugin } from './harbour/harbour-plugin.ts';

type ServerOptions = Parameters<typeof startMCPHTTPServer>[0];

type HarbourServerOptions = Pick<ServerOptions, 'dbPath'> &
  Partial<Omit<ServerOptions, 'dbPath' | 'createServedApp'>> & {
    readonly logError?: (message: string, error: unknown) => void;
  };

// The API of the harbour deployment on a free loopback port with its OAuth
// routes, each option the server's own default unless the test sets it.
// The server and the harbour store stop when the test finishes.
export async function startHarbourMCPServer(options: HarbourServerOptions) {
  const checked = checkDeployment(
    defineDeployment({
      name: 'harbour',
      plugins: [harbourPlugin],
      mcp: {
        tools: ['pepys_search', 'pepys_get', 'pepys_connections', 'pepys_related', 'pepys_path'],
        kinds: harbourPlugin.entityKinds,
        fields: {},
      },
    }),
  );

  invariant(checked.ok, 'the harbour deployment is valid');

  const harbour = await createTestStore({ plugins: [harbourPlugin] });

  registerTestCleanup(() => harbour[Symbol.asyncDispose]());

  const { logError = () => {}, ...serverOptions } = options;

  const server = await startMCPHTTPServer({
    host: '127.0.0.1',
    port: 0,
    publicURL: null,
    allowedHosts: [],
    trustForwardedFrom: [],
    serviceTokensFile: null,
    printSecurity: () => {},
    ...serverOptions,
    createServedApp: (oauth) =>
      createApp(buildQueryContext(harbour.reader, checked.value), { logError, oauth }),
  });

  registerTestCleanup(() => server.stop());

  return { ...server, harbour };
}
