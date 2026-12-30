// The first line of a comment body that holds more than whitespace, cut to a title's length.
export function findFirstLine(body: unknown): string | undefined {
  if (typeof body !== 'string') {
    return undefined;
  }

  for (const line of body.split('\n')) {
    const text = line.trim();

    if (text !== '') {
      return cutTitle(text);
    }
  }

  return undefined;
}

// a list of entities shows each title, and a paragraph can run for thousands of characters
const titleLimit = 200;

// A cut between the two halves of a surrogate pair leaves a lone half, which the host refuses to
// parse, so the cut moves back one.
function cutTitle(text: string): string {
  const isSplit = (text.codePointAt(titleLimit - 1) ?? 0) > 0xff_ff;
  const end = isSplit ? titleLimit - 1 : titleLimit;

  return text.slice(0, end);
}
