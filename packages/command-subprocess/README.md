<div align="center">
  <h1>@pepys/command-subprocess</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/command-subprocess"><img src="https://img.shields.io/npm/v/@pepys/command-subprocess" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**command-subprocess** runs a command to its end, or starts a long-running child, on Bun. The pepys
CLI uses it to run scriptc, wasm-tools and the host binary, so it ships on npm with the CLI.

## Install

```sh
bun add @pepys/command-subprocess
```

## Usage

```ts
import { createCommandRunner } from '@pepys/command-subprocess';

const commands = createCommandRunner();

// runs to its end, and gives the exit code and the output
const result = await commands.run(['wasm-tools', '--version'], { env: process.env });

// starts a child that keeps running, with its output on this process's own
const host = commands.start(['pepys-host', 'run', '--up'], { env: process.env, output: 'inherit' });

host.kill('SIGTERM');

const exitCode = await host.exited;
```
