import { expect, onTestFinished, test } from 'bun:test';
import { brotliCompressSync, deflateRawSync, deflateSync, zstdCompressSync } from 'node:zlib';
import { makeStrictFetch } from './make-strict-fetch.ts';

// A loopback server, because Bun decodes a body in its transport, which a mocked answer skips.
function setupTest() {
  return {
    strictFetch: makeStrictFetch(fetch),
    serve: (body: Uint8Array<ArrayBuffer>, encoding: string) => {
      const server = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        fetch: () => new Response(body, { headers: { 'content-encoding': encoding } }),
      });

      onTestFinished(() => server.stop(true));

      return server.url.href;
    },
  };
}

test.each([
  { form: 'gzip', encoding: 'gzip', compress: Bun.gzipSync },
  { form: 'x-gzip', encoding: 'x-gzip', compress: Bun.gzipSync },
  { form: 'zlib deflate', encoding: 'deflate', compress: deflateSync },
  { form: 'raw deflate', encoding: 'deflate', compress: deflateRawSync },
  { form: 'Brotli', encoding: 'br', compress: brotliCompressSync },
  { form: 'zstd', encoding: 'zstd', compress: zstdCompressSync },
])('it decodes a whole $form body', async (row) => {
  const ctx = setupTest();
  const url = ctx.serve(new Uint8Array(row.compress('low\nhigh\nebb\n')), row.encoding);

  const response = await ctx.strictFetch(new Request(url));

  expect([response.url, await response.text()]).toStrictEqual([url, 'low\nhigh\nebb\n']);
});

test.each([
  { form: 'gzip', encoding: 'gzip', compress: Bun.gzipSync },
  { form: 'zlib deflate', encoding: 'deflate', compress: deflateSync },
  { form: 'raw deflate', encoding: 'deflate', compress: deflateRawSync },
  { form: 'Brotli', encoding: 'br', compress: brotliCompressSync },
  { form: 'zstd', encoding: 'zstd', compress: zstdCompressSync },
])('it rejects a $form body that is cut short', async (row) => {
  const ctx = setupTest();

  const whole = new Uint8Array(row.compress('low\nhigh\nebb\n'));

  const url = ctx.serve(whole.slice(0, -5), row.encoding);

  await expect(ctx.strictFetch(new Request(url))).rejects.toThrow('unexpected end of file');
});

test('it decodes for a caller that passes only the request on', async () => {
  const ctx = setupTest();
  const strictFetch = makeStrictFetch((request) => fetch(request));
  const url = ctx.serve(Bun.gzipSync('low\nhigh\nebb\n'), 'gzip');

  const response = await strictFetch(new Request(url));
  const text = await response.text();

  expect(text).toBe('low\nhigh\nebb\n');
});

test('it rejects a body that is cut short for a caller that passes only the request on', async () => {
  const ctx = setupTest();
  const strictFetch = makeStrictFetch((request) => fetch(request));
  const url = ctx.serve(Bun.gzipSync('low\nhigh\nebb\n').slice(0, -5), 'gzip');

  await expect(strictFetch(new Request(url))).rejects.toThrow('unexpected end of file');
});

test('it keeps the final URL and the redirected flag on a clone, and on a clone of a clone', async () => {
  const ctx = setupTest();
  const url = ctx.serve(Bun.gzipSync('low\nhigh\nebb\n'), 'gzip');

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => Response.redirect(url),
  });

  onTestFinished(() => server.stop(true));

  const response = await ctx.strictFetch(new Request(server.url.href));

  const clone = response.clone();
  const second = clone.clone();

  const text = await second.text();

  expect([clone.url, clone.redirected, second.url, second.redirected, text]).toStrictEqual([
    url,
    true,
    url,
    true,
    'low\nhigh\nebb\n',
  ]);
});

test('it asks for the encodings that Bun asks for by default', async () => {
  const ctx = setupTest();

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) => new Response(request.headers.get('accept-encoding')),
  });

  onTestFinished(() => server.stop(true));

  const native = await fetch(server.url);
  const strict = await ctx.strictFetch(new Request(server.url.href));

  const asked = [await strict.text(), await native.text()];

  expect(asked).toStrictEqual(['gzip, deflate, br, zstd', 'gzip, deflate, br, zstd']);
});

test('it answers an empty body that names an encoding with an empty body', async () => {
  const ctx = setupTest();
  const url = ctx.serve(new Uint8Array(), 'gzip');

  const response = await ctx.strictFetch(new Request(url));
  const text = await response.text();

  expect(text).toBe('');
});
