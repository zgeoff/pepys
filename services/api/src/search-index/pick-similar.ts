// Reciprocal rank fusion, with a rank by meaning counted three times a rank by words: on searches
// that share no words with a title, that finds more than an equal merge.
const rankOffset = 60;
const wordWeight = 1;
const meaningWeight = 3;

// The two lists merged, best first. A tie goes to the better rank by words.
export function pickSimilar(byWords: readonly string[], byMeaning: readonly string[]): string[] {
  const scores = new Map<string, number>();

  for (const [ids, weight] of [
    [byWords, wordWeight],
    [byMeaning, meaningWeight],
  ] as const) {
    for (const [index, id] of ids.entries()) {
      scores.set(id, (scores.get(id) ?? 0) + weight / (rankOffset + index + 1));
    }
  }

  const wordRanks = new Map(byWords.map((id, index) => [id, index]));

  const rankByWords = (id: string) => wordRanks.get(id) ?? byWords.length;

  return [...scores]
    .toSorted(
      ([left, leftScore], [right, rightScore]) =>
        rightScore - leftScore || rankByWords(left) - rankByWords(right),
    )
    .map(([id]) => id);
}
