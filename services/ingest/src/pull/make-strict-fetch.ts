import { promisify } from 'node:util';
import { brotliDecompress, gunzip, inflate, inflateRaw, zstdDecompress } from 'node:zlib';
import type { IngestFetch } from '../types.ts';

// Bun's `fetch` resolves with whatever it could decode of a compressed body that is cut short but
// framed correctly, so a pull would store part of a page and save the cursor past the rest. This one
// decodes each compressed body itself, and rejects for a body that is cut short.
export function makeStrictFetch(send: IngestFetch): (request: Request) => Promise<Response> {
  return async (request) => {
    // Bun asks for no compression when `decompress` is false, so ask for what it asks for otherwise
    if (!request.headers.has('accept-encoding')) {
      request.headers.set('accept-encoding', 'gzip, deflate, br, zstd');
    }

    const response = await send(request, { decompress: false });

    const decode = findDecoder(response.headers.get('content-encoding'));

    if (decode === undefined) {
      return response;
    }

    const buffer = await response.arrayBuffer();

    const sent = new Uint8Array(buffer);

    // a HEAD, a 204 or a 304 answer names an encoding and holds no body
    const decoded = sent.length === 0 ? null : await decodeBody(decode, sent);

    const answer = new Response(decoded, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });

    // a new Response has neither, and a pull may resolve a relative link against the URL
    Object.defineProperties(answer, {
      url: { value: response.url },
      redirected: { value: response.redirected },
    });

    return answer;
  };
}

type Decoder = (sent: Uint8Array) => Promise<Uint8Array>;

// The encodings that Bun's `fetch` decodes. It passes any other body on as sent.
const decoders: ReadonlyMap<string, Decoder> = new Map<string, Decoder>([
  ['gzip', promisify(gunzip)],
  ['x-gzip', promisify(gunzip)],
  ['deflate', decodeDeflate],
  ['br', promisify(brotliDecompress)],
  ['zstd', promisify(zstdDecompress)],
]);

function findDecoder(encoding: string | null): Decoder | undefined {
  return encoding === null ? undefined : decoders.get(encoding.trim().toLowerCase());
}

// Servers send `deflate` both with the zlib header and without it, and Bun's `fetch` reads both.
function decodeDeflate(sent: Uint8Array): Promise<Uint8Array> {
  const header = ((sent[0] ?? 0) << 8) | (sent[1] ?? 0);
  const hasZlibHeader = ((sent[0] ?? 0) & 0x0f) === 8 && header % 31 === 0;
  const decompress = hasZlibHeader ? inflate : inflateRaw;

  return promisify(decompress)(sent);
}

// The copy is a Uint8Array over an ArrayBuffer, which `Response` takes.
async function decodeBody(decode: Decoder, sent: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const decoded = await decode(sent);

  return new Uint8Array(decoded);
}
