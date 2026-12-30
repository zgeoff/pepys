import { dlopen } from 'bun:ffi';

// The value a native library reads for a variable. A write to `process.env`, or a `.env` file that
// Bun loads, changes only what JavaScript reads, except on Windows. Undefined when unset.
export function readNativeVariable(name: string): string | undefined {
  if (process.platform === 'win32') {
    return process.env[name];
  }

  const path = process.platform === 'darwin' ? 'libSystem.B.dylib' : 'libc.so.6';
  const library = dlopen(path, { getenv: { args: ['cstring'], returns: 'cstring' } });

  try {
    const value = library.symbols.getenv(Buffer.from(`${name}\0`));

    return value === null ? undefined : String(value);
  } finally {
    library.close();
  }
}
