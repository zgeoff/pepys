interface SentAsIs {
  decompress: false;
}

// The `fetch` that ingest runs on, such as the global one. It must pass `init` on to Bun, or every
// compressed answer to a pull fails.
export type IngestFetch = (request: Request, init?: SentAsIs) => Promise<Response>;
