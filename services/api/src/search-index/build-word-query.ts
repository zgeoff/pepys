// The full-text query that matches any word of a search. Each word, with the punctuation inside it,
// is one quoted phrase, so `acme/api#412` never matches on `api` alone and punctuation is never
// read as query syntax. Null when the search holds no letter or digit.
export function buildWordQuery(query: string): string | null {
  const words = query.match(/[\p{L}\p{N}]+(?:[^\s\p{L}\p{N}]+[\p{L}\p{N}]+)*/gu);

  return words ? words.map((word) => `"${word.replaceAll('"', ' ')}"`).join(' OR ') : null;
}
