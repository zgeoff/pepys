export interface EventStreamReader {
  // the next event block of the stream, without its closing blank line, or null at its end
  next: () => Promise<string | null>;
}

// Splits the body of a server-sent events response into its event blocks.
export function readEventStream(response: Response): EventStreamReader {
  const body = response.body;

  if (body === null) {
    throw new Error('the response has no body to read events from');
  }

  const reader: { read: () => Promise<{ done: boolean; value?: Uint8Array }> } = body.getReader();

  const decoder = new TextDecoder();

  let buffer = '';

  return {
    next: async () => {
      while (!buffer.includes('\n\n')) {
        const chunk = await reader.read();

        if (chunk.done) {
          return null;
        }

        buffer += decoder.decode(chunk.value, { stream: true });
      }

      const end = buffer.indexOf('\n\n');
      const block = buffer.slice(0, end);

      buffer = buffer.slice(end + 2);

      return block;
    },
  };
}
