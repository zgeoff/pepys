// The SHA-256 of a file in hex, read in chunks, or null when there is no file.
export async function readFileSHA256(path: string): Promise<string | null> {
  const file = Bun.file(path);

  const isPresent = await file.exists();

  if (!isPresent) {
    return null;
  }

  const hasher = new Bun.CryptoHasher('sha256');

  for await (const chunk of file.stream()) {
    hasher.update(chunk);
  }

  return hasher.digest('hex');
}
