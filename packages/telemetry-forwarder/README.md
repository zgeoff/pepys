<div align="center">
  <h1>@pepys/telemetry-forwarder</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/telemetry-forwarder"><img src="https://img.shields.io/npm/v/@pepys/telemetry-forwarder" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/reads/access.md#sender-proof-at-ingest">Sender proof at ingest</a>
  </p>
</div>

**telemetry-forwarder** runs on your own machine. It takes the OTLP/HTTP JSON log exports of your
coding agents, queues them on disk, and sends them to ingest with an identity token signed by the
machine's key, so the [telemetry plug-in](../source-telemetry/README.md) can store them.

## Install

Install it on each machine that runs a coding agent, outside impz.

```sh
bun add --global --exact @pepys/telemetry-forwarder@<version>
pepys-telemetry-forwarder install --issuer study-pc --audience forwarder.pepys.example \
  --ingest-url https://ingest.tailnet.example > study-pc.json
```

1. On the ingest server, put `study-pc.json` in the directory you set with
   `PEPYS_TELEMETRY_FORWARDER_ISSUERS`. Set `PEPYS_TELEMETRY_FORWARDER_AUDIENCE` to
   `forwarder.pepys.example` and restart ingest.
2. On the forwarder machine, run `systemctl --user daemon-reload` and then
   `systemctl --user start pepys-telemetry-forwarder.service`.
3. Point your OTLP/HTTP JSON log exporter at `http://127.0.0.1:4318/v1/logs`.

## Upgrade from `@pepys/source-telemetry`

Earlier versions shipped the forwarder in `@pepys/source-telemetry`. That package no longer ships
the `pepys-telemetry-forwarder` command.

1. Install `@pepys/telemetry-forwarder` as above.
2. Run `pepys-telemetry-forwarder install` again with the same options. The unit's `ExecStart` is
   the real path of the command file, which now sits in the new package.
3. Run `systemctl --user daemon-reload`, then restart the unit.

A machine that upgrades only `@pepys/source-telemetry` keeps a unit that points at the old global
install.

## Documentation

[pepys docs](../../docs/README.md)
