<div align="center">
  <h1>@pepys/cli</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/cli"><img src="https://img.shields.io/npm/v/@pepys/cli" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**cli** is the `pepys` command: it checks and builds your plug-ins and deployments, and starts a
whole deployment with one command.

## Install

```sh
bun add -d @pepys/cli
```

## Usage

Check a plug-in and write its glue, each consumer's boundary types and SQL schema:

```sh
bunx pepys build src/plugin.ts
```

Compile each consumer to WebAssembly, check the glue in CI, and run a deployment with the settings
that [the deploying runbook](../../docs/runbooks/deploying.md#start-every-process-with-one-command)
lists:

```sh
bunx pepys build deployment.ts --out build
bunx pepys build deployment.ts --check
bunx pepys start deployment.ts
```

## Features

- **[Glue you never write](../../docs/architecture/consumers/plug-ins-and-build.md):** `build`
  writes each consumer's boundary types and SQL schema from what the plug-in declares.
- **[WebAssembly consumers](../../docs/runbooks/deploying.md#2-build-the-consumers):** `--out`
  compiles each consumer with zig and wasm-tools, and writes `consumers.json`.
- **[A CI check](../../docs/architecture/consumers/plug-ins-and-build.md#the-glue):** `--check`
  fails when a glue file is stale.
- **[One command to run it all](../../docs/runbooks/deploying.md#start-every-process-with-one-command):**
  `start` runs ingest, the API and the host, with the settings the runbook lists.

## Documentation

Read [Plug-ins and the build](../../docs/architecture/consumers/plug-ins-and-build.md) for how
`pepys build` works.
