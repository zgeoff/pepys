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

You need [Bun](https://bun.sh) and a Linux machine with a systemd user session. Install it on each
machine that runs a coding agent, outside impz.

```sh
bun add --global --exact @pepys/telemetry-forwarder@<version>
```

## Usage

Create the machine's identity and the systemd unit. The command prints the trust document for
ingest.

```sh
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

- **Disk queue:** each log export is written to a spool on disk before it is sent, so a restart or
  an ingest outage loses nothing.
- **Signed sender:** each send carries an identity token signed by the machine's key.

## Configuration

Set `PEPYS_FORWARDER_HOST`, `PEPYS_FORWARDER_PORT`, `PEPYS_FORWARDER_SPOOL_DIR` and
`PEPYS_FORWARDER_IDENTITY_DIR` in the shell that runs `install`, and it copies them into the unit.
The settings and their defaults are in [`read-settings.ts`](./src/settings/read-settings.ts).

## Upgrade from `@pepys/source-telemetry`

Earlier versions shipped the forwarder in `@pepys/source-telemetry`. That package no longer ships
the `pepys-telemetry-forwarder` command.

1. Install `@pepys/telemetry-forwarder` as above.
2. Run `pepys-telemetry-forwarder install` again with the same options, in a shell that sets the
   same `PEPYS_FORWARDER_*` variables as before. A variable left out drops from the unit, so a moved
   spool or identity folder reverts to its default and the forwarder stops reading the old one. The
   unit's `ExecStart` is the real path of the command file, which now sits in the new package.
3. Run `systemctl --user daemon-reload`, then restart the unit.

A machine that upgrades only `@pepys/source-telemetry` keeps a unit that points at the old global
install.

## Documentation

[pepys docs](../../docs/README.md)
