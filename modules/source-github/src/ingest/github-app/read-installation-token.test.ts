import { expect, test } from 'bun:test';
import { createLogger } from '@pepys/kit';
import { mockNetwork } from '@pepys/mock-network';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createFakeGitHub } from '@zgeoff/testing/github';
import { buildAppJWT } from './build-app-jwt.ts';
import { readInstallationToken } from './read-installation-token.ts';

function setupTest() {
  const clock = createFakeClock({ startMs: 1_800_000_000_000 });
  const github = createFakeGitHub({ clock });

  mockNetwork.use(...github.handlers);

  return {
    clock,
    github,
    readToken: (repository: string, privateKey: string) =>
      readInstallationToken(repository, () => buildAppJWT('4242', privateKey, clock.now()), {
        log: createLogger({ write: () => {} }),
        fetch,
        signal: new AbortController().signal,
      }),
  };
}

test('it creates the token with a JWT signed after the installation answer', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ id: 4242 });

  ctx.github.repos.seed({ fullName: 'acme/harbour' });
  ctx.github.installations.seed({ appID: 4242, repos: ['acme/harbour'], tokens: ['ghs_quay'] });

  // each answer takes GitHub eleven minutes, so a JWT signed before it has expired
  ctx.github.intercept(async (_request, answer) => {
    const answered = await answer();

    ctx.clock.advance(660_000);

    return answered;
  });

  const token = await ctx.readToken('acme/harbour', app.privateKey);

  expect(token).toStrictEqual({ kind: 'token', token: 'ghs_quay' });
});
