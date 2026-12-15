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
machine's key, so the [telemetry plug-in](../../modules/source-telemetry/README.md) can store them.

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

- **Disk queue:** the forwarder writes each log export to a spool on disk before it sends it, so a
  restart loses nothing. When the forwarder can't reach ingest, or ingest answers `401`, `403` or
  `404`, it keeps the export and retries. When ingest answers `500` four times in a row, or answers
  `400`, `413`, `415` or `422` once, it moves the export to the spool's `failed` file and sends the
  next one.
- **Signed sender:** each send carries an identity token signed by the machine's key. Ingest checks
  the token; see
  [Sender proof at ingest](../../docs/architecture/reads/access.md#sender-proof-at-ingest).

## Configuration

Set these variables in the shell where you run `install`, which copies them into the unit. `install`
sets `PEPYS_FORWARDER_INGEST_URL`, `PEPYS_FORWARDER_ISSUER` and `PEPYS_FORWARDER_AUDIENCE` from its
`--ingest-url`, `--issuer` and `--audience` options.

| Variable                       | Default                                       |
| ------------------------------ | --------------------------------------------- |
| `PEPYS_FORWARDER_HOST`         | `127.0.0.1`                                   |
| `PEPYS_FORWARDER_PORT`         | `4318`                                        |
| `PEPYS_FORWARDER_SPOOL_DIR`    | `~/.local/state/pepys-telemetry-forwarder`    |
| `PEPYS_FORWARDER_IDENTITY_DIR` | `~/.config/pepys-telemetry-forwarder`         |
| `PEPYS_FORWARDER_INGEST_URL`   | unset: the forwarder only receives and queues |
| `PEPYS_FORWARDER_ISSUER`       | required when the ingest URL is set           |
| `PEPYS_FORWARDER_AUDIENCE`     | required when the ingest URL is set           |

## Upgrade from `@pepys/source-telemetry`

Earlier versions shipped the forwarder in `@pepys/source-telemetry`. That package no longer ships
the `pepys-telemetry-forwarder` command.

1. Install `@pepys/telemetry-forwarder` as above.
2. Run `pepys-telemetry-forwarder install` again with the same options, in a shell that sets the
   same `PEPYS_FORWARDER_*` variables as before. A variable left out drops from the unit, so a moved
   spool or identity folder reverts to its default and the forwarder stops reading the old one. The
   unit's `ExecStart` is the real path of the command file, which now sits in the new package.
3. Run `systemctl --user daemon-reload`, then restart the unit.

If you upgrade only `@pepys/source-telemetry`, the unit keeps pointing at the old global install.

## Documentation

[pepys docs](../../docs/README.md)
