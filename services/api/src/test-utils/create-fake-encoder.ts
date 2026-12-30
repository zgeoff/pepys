import type { Encoder } from '../encoder/encoder.ts';

export interface FakeEncoder extends Encoder {
  // the title of each record it encoded, in order
  readonly records: readonly string[];
}

// An encoder whose meaning is a list of topics: a text is near another when both hold words of the
// same topic, such as `['boat', 'ship']`. `id` stands for the model and its rules.
export function createFakeEncoder(
  topics: readonly (readonly string[])[],
  id = 'fake-encoder',
): FakeEncoder {
  const records: string[] = [];

  const encode = (text: string): Float32Array => {
    const words: string[] = text.toLowerCase().match(/\p{L}+/gu) ?? [];
    const counts = topics.map((topic) => words.filter((word) => topic.includes(word)).length);

    // the last number keeps a text of no topic from a zero vector
    const values = [...counts, 0.1];
    const norm = Math.hypot(...values);

    return new Float32Array(values.map((value) => value / norm));
  };

  return {
    id,
    records,
    encodeQuery: (text) => Promise.resolve(encode(text)),
    encodeRecord: (title, body) => {
      records.push(title);

      return Promise.resolve(encode(`${title} ${body}`));
    },
    close: () => Promise.resolve(),
  };
}
