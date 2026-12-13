import { ToolInputError } from '@pepys/kit';

export const answerLimitBytes = 12_000;

interface Selection {
  output: Record<string, unknown>;
  rows: readonly { item: unknown; key: unknown }[];
  total: number;
}

export function buildPage(
  selection: Selection,
  limit: number,
  encode: (key: unknown) => string,
  narrow: string,
) {
  const rows = selection.rows;
  const total = selection.total;
  const output = selection.output;

  for (let count = Math.min(limit, rows.length); count >= 0; count--) {
    const last = rows[count - 1];

    if (!last && rows.length > 0) {
      break;
    }

    const result = {
      ...output,
      live: true,
      total,
      items: rows.slice(0, count).map((row) => row.item),
      ...(last && rows.length > count ? { nextCursor: encode(last.key) } : {}),
    };

    if (Buffer.byteLength(JSON.stringify(result)) <= answerLimitBytes) {
      return result;
    }
  }

  throw new ToolInputError(narrow);
}
