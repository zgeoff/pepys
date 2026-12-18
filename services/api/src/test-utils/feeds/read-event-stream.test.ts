import { expect, test } from 'bun:test';
import { readEventStream } from './read-event-stream.ts';

test('it reads each event block of a body that arrives in uneven chunks, then null', async () => {
  const encoder = new TextEncoder();

  const chunks = [
    'event: data\ndata:[1]\n',
    '\nevent: control\ndata:{"a":1}\n\nevent: da',
    'ta\n\n',
  ];

  const response = new Response(
    new ReadableStream<Uint8Array>({
      start: (controller) => {
        for (const chunk of chunks) {
          controller.enqueue(encoder.encode(chunk));
        }

        controller.close();
      },
    }),
  );

  const events = readEventStream(response);

  expect([
    await events.next(),
    await events.next(),
    await events.next(),
    await events.next(),
  ]).toStrictEqual(['event: data\ndata:[1]', 'event: control\ndata:{"a":1}', 'event: data', null]);
});
