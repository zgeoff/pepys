<div align="center">
  <h1>@pepys/source-telemetry</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/source-telemetry"><img src="https://img.shields.io/npm/v/@pepys/source-telemetry" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/plug-ins/telemetry.md">The telemetry plug-in</a>
  </p>
</div>

**source-telemetry** brings your coding agents' OpenTelemetry logs into pepys, as one row per model
request and one per turn cost.

## Install

```sh
bun add @pepys/source-telemetry @pepys/kit
bun add -d @pepys/cli
```

Install zig and wasm-tools too. The build compiles each consumer with them.

## Usage

Add the plug-in to a deployment, then build its consumers:

```ts
// deployment.ts
import { defineDeployment } from '@pepys/kit';
import { telemetryPlugin } from '@pepys/source-telemetry';

export const deployment = defineDeployment({ name: 'home', plugins: [telemetryPlugin] });
```

```sh
bunx pepys build deployment.ts --out build
```

On a machine that impz doesn't run, install the forwarder:

```sh
bun add --global --exact @pepys/source-telemetry@<version>
pepys-telemetry-forwarder install --issuer study-pc --audience forwarder.pepys.example \
  --ingest-url https://ingest.tailnet.example > study-pc.json
```

## Features

- **[Two consumers](../../docs/architecture/plug-ins/telemetry.md):**
  `telemetryModelRequestConsumer` and `telemetryTurnCostConsumer` build the model request and turn
  cost tables.
- **[A session query](../../docs/architecture/plug-ins/telemetry.md#the-query):**
  `sessionModelRequestsQuery` returns the model requests of one session that a named sender, by
  `issuer` and `subject`, stored.
- **[A forwarder](../../docs/architecture/plug-ins/telemetry-forwarder.md#set-up-a-machine):**
  `pepys-telemetry-forwarder` spools each export on your machine, and sends it to ingest signed with
  the machine's own key.

## Documentation

Read [the telemetry plug-in](../../docs/architecture/plug-ins/telemetry.md) for the routes, the
facts and the consumers, and
[the forwarder](../../docs/architecture/plug-ins/telemetry-forwarder.md) to set up a machine.
