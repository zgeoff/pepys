import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mockNetwork } from '@pepys/mock-network';
import { HttpResponse, http } from 'msw';
import { writeModelFiles } from './write-model-files.ts';

async function setupTest() {
  const folder = await mkdtemp(join(tmpdir(), 'pepys-model-'));

  const requests: string[] = [];

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  mockNetwork.use(
    http.get('https://models.example/:name', (info) => {
      requests.push(info.request.url);

      return info.params['name'] === 'gone'
        ? new HttpResponse(null, { status: 503 })
        : HttpResponse.text('a model graph');
    }),
  );

  return {
    folder,
    requests,
    sha256: new Bun.CryptoHasher('sha256').update('a model graph').digest('hex'),
  };
}

test('it writes each file once its SHA-256 matches', async () => {
  const ctx = await setupTest();

  const file = { name: 'onnx/graph', url: 'https://models.example/graph', sha256: ctx.sha256 };

  const written = await writeModelFiles({ folder: ctx.folder, files: [file], fetch });
  const text = await Bun.file(join(ctx.folder, 'onnx/graph')).text();

  expect({ written, text }).toStrictEqual({ written: ['onnx/graph'], text: 'a model graph' });
});

test('it downloads nothing for a file already in place', async () => {
  const ctx = await setupTest();

  const file = { name: 'graph', url: 'https://models.example/graph', sha256: ctx.sha256 };

  await writeModelFiles({ folder: ctx.folder, files: [file], fetch });

  const written = await writeModelFiles({ folder: ctx.folder, files: [file], fetch });

  expect({ written, requests: ctx.requests }).toStrictEqual({
    written: [],
    requests: ['https://models.example/graph'],
  });
});

test('it leaves nothing under the name of a file with another SHA-256', async () => {
  const ctx = await setupTest();

  const file = { name: 'graph', url: 'https://models.example/graph', sha256: 'ab' };
  const writing = writeModelFiles({ folder: ctx.folder, files: [file], fetch });

  await expect(writing).rejects.toThrow('https://models.example/graph has SHA-256');

  const names = await readdir(ctx.folder);

  expect(names).toStrictEqual([]);
});

test('it names the download that fails', async () => {
  const ctx = await setupTest();

  const file = { name: 'gone', url: 'https://models.example/gone', sha256: ctx.sha256 };
  const writing = writeModelFiles({ folder: ctx.folder, files: [file], fetch });

  await expect(writing).rejects.toThrow('https://models.example/gone answered HTTP 503');
});

test('it keeps a file whole when two downloads into one folder overlap', async () => {
  const ctx = await setupTest();

  const file = { name: 'graph', url: 'https://models.example/graph', sha256: ctx.sha256 };

  const written = await Promise.all([
    writeModelFiles({ folder: ctx.folder, files: [file], fetch }),
    writeModelFiles({ folder: ctx.folder, files: [file], fetch }),
  ]);

  const names = await readdir(ctx.folder);

  expect({ written, names }).toStrictEqual({ written: [['graph'], ['graph']], names: ['graph'] });
});
