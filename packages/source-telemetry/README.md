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

**source-telemetry** imports your coding agents' OpenTelemetry logs into pepys and stores one row
per model request and one per turn cost.

## Install

```sh
bun add @pepys/source-telemetry @pepys/kit
bun add -d @pepys/cli
```

Install zig and wasm-tools because you need both to compile each consumer.

## Usage

Add the plug-in to a deployment, then build its consumers.

```ts
// deployment.ts
import { defineDeployment } from '@pepys/kit';
import { telemetryPlugin } from '@pepys/source-telemetry';

export const deployment = defineDeployment({ name: 'home', plugins: [telemetryPlugin] });
```

```sh
bunx pepys build deployment.ts --out build
```

If you run a machine outside impz, install the forwarder on that machine.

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

- **Consumers:** `telemetryModelRequestConsumer` and `telemetryTurnCostConsumer` build the model
  request and turn cost tables.
- **[A session query](../cli/e2e/journey-three-plugins.test.ts):** Use `sessionModelRequestsQuery`
  to read the model requests that a sender identified by `issuer` and `subject` stored for one
  session.
- **[A forwarder](../../docs/architecture/reads/access.md#sender-proof-at-ingest):**
  `pepys-telemetry-forwarder` queues exports locally and sends them to ingest with an identity token
  signed by the machine's key.
- **[Reports for agents](../../docs/architecture/reads/access.md#choose-what-agents-can-read):**
  Build `pepys_telemetry_usage` and `pepys_telemetry_requests` with `buildTelemetryTools`, which
  maps each sender name to an issuer and subject. Add both to the plug-in's tools, and list them in
  the deployment's `mcp.tools`:

  ```ts
  const reports = buildTelemetryTools({ quay: { issuer: 'harbour', subject: 'pier' } });
  const telemetry = { ...telemetryPlugin, tools: [reports.usage, reports.requests] };
  ```

## Documentation

[pepys docs](../../docs/README.md)
