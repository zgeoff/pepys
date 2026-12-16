import { expect, test } from 'bun:test';
import { createLogger } from '@pepys/kit';
import { requestGithubAPI } from './request-github-api.ts';

function setupTest() {
  const sent: Request[] = [];

  return {
    sent,
    call: {
      log: createLogger({ write: () => {} }),
      fetch: (request: Request) => {
        sent.push(request);

        return Promise.resolve(new Response('{"id":7}', { status: 200 }));
      },
      signal: new AbortController().signal,
    },
  };
}

test('it sends the call through the fetch of the call, with the token and the API version', async () => {
  const ctx = setupTest();

  const answer = await requestGithubAPI('/repos/acme/harbour', 'ghs_quay', ctx.call);

  expect(answer).toStrictEqual({ status: 200, text: '{"id":7}', body: { id: 7 }, next: undefined });

  expect(ctx.sent.map((request) => request.url)).toStrictEqual([
    'https://api.github.com/repos/acme/harbour',
  ]);

  expect(ctx.sent[0]?.headers.get('authorization')).toBe('Bearer ghs_quay');
  expect(ctx.sent[0]?.headers.get('x-github-api-version')).toBe('2022-11-28');
});
