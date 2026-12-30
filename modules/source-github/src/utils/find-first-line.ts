// a list of entities shows each title, and a paragraph can run for thousands of characters
const titleLimit = 200;

// The first line of a comment body that holds more than whitespace, cut to a title's length.
export function findFirstLine(body: unknown): string | undefined {
  if (typeof body !== 'string') {
    return undefined;
  }

  for (const line of body.split('\n')) {
    const text = line.trim();

    if (text !== '') {
      return text.slice(0, titleLimit);
    }
  }

  return undefined;
}
