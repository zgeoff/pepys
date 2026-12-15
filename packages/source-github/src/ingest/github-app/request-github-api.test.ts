import { expect, test } from 'bun:test';
import { createLogger } from '@pepys/kit';
import { requestGithubAPI } from './request-github-api.ts';

test('it sends the call through the fetch of the call, with the token and the API version', async () => {
  const sent: Request[] = [];

  const answer = await requestGithubAPI('/repos/acme/harbour', 'ghs_quay', {
    log: createLogger({ write: () => {} }),
    fetch: (request) => {
      sent.push(request);

      return Promise.resolve(new Response('{"id":7}', { status: 200 }));
    },
    signal: new AbortController().signal,
  });

  expect(answer).toStrictEqual({ status: 200, text: '{"id":7}', body: { id: 7 }, next: undefined });

  expect(sent.map((request) => request.url)).toStrictEqual([
    'https://api.github.com/repos/acme/harbour',
  ]);

  expect(sent[0]?.headers.get('authorization')).toBe('Bearer ghs_quay');
  expect(sent[0]?.headers.get('x-github-api-version')).toBe('2022-11-28');
});
