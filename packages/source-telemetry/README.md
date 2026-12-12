<div align="center">
  <h1>@pepys/source-telemetry</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/source-telemetry"><img src="https://img.shields.io/npm/v/@pepys/source-telemetry" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/reads/access.md#sender-proof-at-ingest">Sender proof at ingest</a>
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

1. On the ingest server, put `study-pc.json` in the directory you set with
   `PEPYS_TELEMETRY_FORWARDER_ISSUERS`. Set `PEPYS_TELEMETRY_FORWARDER_AUDIENCE` to
   `forwarder.pepys.example` and restart ingest.
2. On the forwarder machine, run `systemctl --user daemon-reload` and then
   `systemctl --user start pepys-telemetry-forwarder.service`.
3. Point your OTLP/HTTP JSON log exporter at `http://127.0.0.1:4318/v1/logs`.

## Features

- **Two consumers:**
  `telemetryModelRequestConsumer` and `telemetryTurnCostConsumer` build the model request and turn
  cost tables.
- **A session query:**
  `sessionModelRequestsQuery` returns the model requests of one session that a named sender, by
  `issuer` and `subject`, stored.
- **A forwarder:**
  `pepys-telemetry-forwarder` spools each export on your machine, and sends it to ingest signed with
  the machine's own key.

## Documentation

See [Sender proof at ingest](../../docs/architecture/reads/access.md#sender-proof-at-ingest) for how ingest checks telemetry senders.
