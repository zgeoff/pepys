import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { McpRegistrar } from '@orpc/mcp';
import { COMMON_ERROR_STATUSES, ORPCError, onError } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';
import type { Access } from '@zgeoff/mcp-auth';
import { createMCPHTTPApp } from '@zgeoff/mcp-auth/elysia';
import { Elysia } from 'elysia';
import { z } from 'zod';
import { handleFeedRequest } from '../feeds/handle-feed-request.ts';
import type { FeedRuntime } from '../feeds/types.ts';
import type { GrantScope } from '../oauth/constants.ts';
import { answerMCPRequest } from '../oauth/http/answer-mcp-request.ts';
import type { MCPServedOptions } from '../oauth/http/start-mcp-http-server.ts';
import type { QueryContext } from '../queries/types.ts';
import { createMCPRouter } from '../tools/create-mcp-router.ts';
import { createRouter } from './create-router.ts';

interface AppDependencies {
  logError: (message: string, error: unknown) => void;

  // The OAuth server's routes, which guard /mcp; null serves /rpc alone.
  oauth: MCPServedOptions | null;

  // The clock and the stop signal of the feed routes. A deployment with `feeds` needs it.
  feeds?: FeedRuntime;
}

// Bun closes a connection after 10 quiet seconds, and the MCP library's own default is 15, so a
// client's quiet listen stream would drop and reopen all day.
const MCP_KEEP_ALIVE_MS = 5000;

export function createApp(context: QueryContext, dependencies: AppDependencies) {
  const feeds = dependencies.feeds;

  if (context.deployment.feeds.length > 0 && feeds === undefined) {
    throw new Error('the deployment serves feeds, so createApp needs the feeds dependency');
  }

  const router = createRouter(context.deployment.queries);

  // A contract's own status has no effect in oRPC v2: the handler's map gives each code its HTTP
  // status, and a code the map lacks gets 400. The map sets 503 itself, so it rests on no default.
  const rpc = new RPCHandler(router, {
    errorStatuses: { ...COMMON_ERROR_STATUSES, SERVICE_UNAVAILABLE: 503 },
    clientInterceptors: [onError(makeErrorLog('/rpc', dependencies.logError))],
  });

  const registrar = new McpRegistrar(createMCPRouter(context), {
    clientInterceptors: [
      onError(makeErrorLog('/mcp', dependencies.logError)),
      onError(limitInputError),
    ],
  });

  const mcp = createMcpHandler(
    async () => {
      const server = new McpServer({ name: `pepys-${context.deployment.name}`, version: '1.0.0' });

      await registrar.register(server, { context });

      return server;
    },
    { keepAliveMs: MCP_KEEP_ALIVE_MS },
  );

  // A feed stays open between reads, so the server's idle timeout would close a quiet one.
  const app = new Elysia()
    .all('/rpc/feeds/*', { parse: 'none' }, (route) => {
      if (feeds === undefined) {
        return new Response('no feed has this name', { status: 404 });
      }

      route.server?.timeout(route.request, 0);

      return handleFeedRequest(route.request, context, feeds, dependencies.logError);
    })
    .all('/rpc/*', { parse: 'none' }, async (route) => {
      const result = await rpc.handle(route.request, { prefix: '/rpc', context });

      return result.matched ? result.response : new Response('not found', { status: 404 });
    });

  const oauth = dependencies.oauth;

  if (oauth === null) {
    return app;
  }

  const metadataURL = `${oauth.auth.issuer}${oauth.auth.paths.machine.mcpResourceMetadata}`;

  const handleMCPRequest = (request: Request, access: Access<GrantScope, null>) =>
    answerMCPRequest({ metadataURL, mcp }, request, access);

  return app.use(
    createMCPHTTPApp({
      ...oauth,
      mcp: { fetch: handleMCPRequest },
      besidePrefix: '/rpc/',
    }),
  );
}

interface ProcedureCall {
  path: readonly string[];
}

// Both transports answer an unexpected error with a bare 500 or error result, so the server log
// is the only place its cause shows.
function makeErrorLog(transport: string, logError: AppDependencies['logError']) {
  return (error: unknown, call: ProcedureCall): void => {
    if (isUnexpectedError(error)) {
      logError(`the ${transport} call of ${call.path.join('.')} failed`, error);
    }
  };
}

// oRPC throws a failed output check as INTERNAL_SERVER_ERROR, a fault of the server's own.
function isUnexpectedError(error: unknown): boolean {
  return !(error instanceof ORPCError) || error.code === 'INTERNAL_SERVER_ERROR';
}

const issuePath = z.array(z.union([z.string(), z.number()]));
const validationIssue = z.object({ message: z.string(), path: issuePath });
const validationError = z.object({ issues: z.array(validationIssue) });

function limitInputError(cause: unknown): void {
  if (cause instanceof ORPCError && cause.code === 'BAD_REQUEST' && cause.data !== undefined) {
    const first = validationError.safeParse(cause.data).data?.issues[0];

    const message = first
      ? `${first.path.join('.')}: ${first.message}`
      : 'Check the tool input against the listed fields.';

    throw new ORPCError('BAD_REQUEST', { message: message.slice(0, 512) });
  }
}
