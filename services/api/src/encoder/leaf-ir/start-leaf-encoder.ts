import { join } from 'node:path';
import type { Result } from '@pepys/kit';
import invariant from 'tiny-invariant';
import type { Encoder } from '../encoder.ts';
import { buildEncoderID } from './build-encoder-id.ts';
import { buildQueryIDs, queryTokenLimit } from './build-query-ids.ts';
import { buildRecordIDs, recordTokenLimit } from './build-record-ids.ts';
import { modelFiles } from './model-files.ts';
import { readModelFaults } from './read-model-faults.ts';

const bodyCharacters = 2048;

// The model card asks for this prefix on a query and for none on a stored text.
const queryPrefix = 'Represent this sentence for searching relevant passages: ';
const tokenType = 0n;

// The ID holds how a record's tokens are laid out, so a change to the layout rebuilds the index.
const layout = buildRecordIDs({ special: { start: 1, end: 2 }, title: [3], body: [4] }).join(' ');

// The index strips HTML comments before the encoder reads a body, so that rule is part of the ID.
const rules = `record ${recordTokenLimit} tokens as ${layout} of type ${tokenType}, body ${bodyCharacters} characters without HTML comments, query ${queryTokenLimit} tokens`;

// LEAF-IR with its q8 weights on the ONNX runtime. It starts only on the pinned files, so a wrong
// revision or a damaged download never encodes.
export async function startLeafEncoder(folder: string): Promise<Result<Encoder, string>> {
  const faults = await readModelFaults(folder, modelFiles);

  if (faults.length > 0) {
    return {
      ok: false,
      failure: `the model in ${folder} is not the pinned one (${faults.join('; ')}); run \`pepys search-model ${folder}\``,
    };
  }

  // Dynamic, so a process that never searches by meaning loads no native runtime.
  const [ort, { Tokenizer }] = await Promise.all([
    import('onnxruntime-node'),
    import('@huggingface/tokenizers'),
  ]);

  // The runtime scans for GPUs even for a CPU session, and on some virtual machines it warns about
  // a device it can't read.
  ort.env.logLevel = 'error';

  const [tokenizerJSON, tokenizerConfig] = await Promise.all([
    readJSONObject(join(folder, 'tokenizer.json')),
    readJSONObject(join(folder, 'tokenizer_config.json')),
  ]);

  const tokenizer = new Tokenizer(tokenizerJSON, tokenizerConfig);

  const [start, end] = tokenizer.encode('').ids;

  invariant(start !== undefined && end !== undefined, 'the tokenizer wraps a text in two tokens');

  const special = { start, end };
  const tokenize = (text: string) => tokenizer.encode(text, { add_special_tokens: false }).ids;

  // The session loads by path, so the runtime finds the .onnx_data weights beside the graph.
  const session = await ort.InferenceSession.create(join(folder, 'onnx/model_quantized.onnx'), {
    executionProviders: ['cpu'],
    interOpNumThreads: 1,

    // The runtime takes a thread per core by default, which leaves the host's other work none.
    intraOpNumThreads: 2,
  });

  // The q8 graph scales each run by its largest values, so a text in a batch encodes differently
  // from the same text alone. Each run holds one text.
  const run = async (ids: readonly number[]): Promise<Float32Array> => {
    const shape = [1, ids.length];

    const outputs = await session.run({
      input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), shape),
      attention_mask: new ort.Tensor('int64', new BigInt64Array(ids.length).fill(1n), shape),
      token_type_ids: new ort.Tensor('int64', new BigInt64Array(ids.length).fill(tokenType), shape),
    });

    const pooled = outputs['sentence_embedding']?.data;

    invariant(pooled instanceof Float32Array, 'the model gives a float32 sentence_embedding');

    return normalizeVector(pooled);
  };

  // Releasing the session under a run is unsafe, so close waits for each run in flight.
  const runs = new Set<Promise<Float32Array>>();

  let isClosed = false;

  const runTracked = async (ids: readonly number[]): Promise<Float32Array> => {
    invariant(!isClosed, 'the encoder is closed');

    const pending = run(ids);

    runs.add(pending);

    try {
      const vector = await pending;

      return vector;
    } finally {
      runs.delete(pending);
    }
  };

  return {
    ok: true,
    value: {
      id: buildEncoderID(modelFiles, rules),
      encodeQuery: (text) => {
        const tokens = tokenize(`${queryPrefix}${text}`);

        return runTracked(buildQueryIDs(special, tokens));
      },
      encodeRecord: (title, body) => {
        const titleTokens = tokenize(title);

        // cut before tokenizing: a long body would cost memory for tokens that are thrown away
        const bodyTokens = tokenize(body.slice(0, bodyCharacters));

        return runTracked(buildRecordIDs({ special, title: titleTokens, body: bodyTokens }));
      },
      close: async () => {
        isClosed = true;

        await Promise.allSettled(runs);
        await session.release();
      },
    },
  };
}

async function readJSONObject(path: string): Promise<object> {
  const value: unknown = await Bun.file(path).json();

  invariant(typeof value === 'object' && value !== null, `${path} holds a JSON object`);

  return value;
}

function normalizeVector(vector: Float32Array): Float32Array {
  const norm = Math.hypot(...vector);

  return norm === 0 ? vector : vector.map((value) => value / norm);
}
