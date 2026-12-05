# The telemetry forwarder

A coding agent on the owner's PC exports its OTLP log records to a program on the same machine, the
forwarder, and the forwarder sends them on to pepys. The PC needs the forwarder because the PC holds
no identity that ingest trusts: [impz](../ingest/ingest.md#the-sender-proof) gives each of its
virtual machines an identity token, and a machine outside impz has none. The forwarder makes a key
for the machine, and signs a token of the same form with it.

The forwarder is the program `pepys-telemetry-forwarder` of `@pepys/source-telemetry`, with two
commands. `run` starts its two parts:

- The receiver takes each export from the agent's exporter on the machine's loopback address, and
  appends it to a spool file.
- The send loop reads the spool files, and posts each export to the
  [sender route](./telemetry.md#the-sender-route) of ingest.

`install` sets a machine up; see [Identity and install](#identity-and-install).

## The receiver

The receiver's answer to an exporter depends only on the append to the spool file, never on ingest.
The receiver answers 200 to a log export once the export's line is on disk, so an outage of ingest
loses no export. The exporter of Codex, one of the agents, never sends a failed export a second
time. A receiver that waited on ingest before it answered would therefore lose Codex's exports in
every outage.

| The request                                    | The receiver answers       |
| ---------------------------------------------- | -------------------------- |
| a log export, stored                           | 200                        |
| a log export, and the append fails             | 503                        |
| a body that is not JSON                        | 400                        |
| a content type other than `application/json`   | 415                        |
| a metrics or traces export                     | 200, and it stores nothing |
| `GET /health`, with the send loop in `stopped` | 503, with the send state   |
| `GET /health`, in every other state            | 200, with the send state   |

The receiver stores no metrics and no traces because ingest stores neither. The body of
`GET /health` holds the [send state](#the-send-loop) and the count of lines in the `failed` files.
With no ingest URL set, `run` starts the receiver alone, and the send state is `off`.

## The spool folder

The receiver and the send loop pass exports to each other only through the files of the spool
folder. The receiver reads the send state only to answer `GET /health`. The receiver therefore
stores exports while the send loop waits on ingest, and the send loop sends the spool while no
export arrives.

| File                       | Holds                                                         | Written by    |
| -------------------------- | ------------------------------------------------------------- | ------------- |
| `<UTC day>-logs.jsonl`     | one export per line, for the exports received on that day     | the receiver  |
| `positions.json`           | for each spool file, the byte offset of its first unsent line | the send loop |
| `failed/<spool file name>` | each line of that spool file that the send loop gave up on    | the send loop |
| `forwarder.lock`           | the lock of the `run` process                                 | `run`         |

A line holds the time of receipt, the path `/v1/logs`, the exporter's `user-agent` and the export as
parsed JSON. The send loop never deletes a file under `failed/`. It deletes a spool file of an
earlier day a week after it first finds the file with no unsent line, and it keeps the time of that
find in `positions.json`, so the week survives a restart of `run`. A line that the send loop gave up
on counts as sent.

At most one `run` process works on a spool folder, because two send loops would each overwrite the
positions that the other wrote. `run` holds a kernel lock on `forwarder.lock` for as long as it
runs, and a second `run` on the same folder logs an error and exits 1. The kernel frees the lock
when the process ends, so a `run` that crashed never blocks the next one.

The forwarder calls `fsync` on each file it writes, and on the folder that lists a file it made or
renamed, before it acts on the write. When it makes or opens the spool, `failed` or identity folder,
it also syncs each folder above it up to the root, since an earlier process can have stopped before
those syncs. A power failure therefore loses nothing that the forwarder has acted on:

- The receiver answers 200 only after the sync of the export's line.
- The send loop moves the position past a line that it gave up on only after the sync of the line's
  copy under `failed/`.
- The send loop sends the next line only after the sync of the new `positions.json`, which it writes
  to a temporary file and renames.

## The send loop

The send loop has one request in flight. Before each request it picks the newest spool file that
holds an unsent line, and sends the first unsent line of that file. An export of today therefore
never waits behind the unsent lines of earlier days. The send loop has two waits, each with a length
fixed in the code. The retry wait doubles after each answer of the table's last row, up to a limit,
and returns to its first length when the position moves. The slow wait is one fixed length, longer
than that limit. The send loop acts on each answer of ingest by the first row that fits:

| Ingest answers             | The send loop                                                     | Send state |
| -------------------------- | ----------------------------------------------------------------- | ---------- |
| 2xx                        | moves the position past the line, and sends the next line at once | `sending`  |
| 400, 413, 415 or 422       | copies the line to `failed/`, moves the position, and goes on     | `sending`  |
| 500, the first three times | keeps the line, and sends it again after the slow wait            | `stopped`  |
| 500, the fourth time       | copies the line to `failed/`, moves the position, and goes on     | `sending`  |
| 401, 403 or 404            | keeps the line, and sends it again after the slow wait            | `stopped`  |
| any other answer, or none  | keeps the line, and sends it again after the retry wait           | `waiting`  |

- Ingest answers 400, 413, 415 or 422 only for a body that it refuses on every resend, so the send
  loop gives up on the line at once.
- A 500 can come from a fault of the deployment or from one export, so the send loop tries the line
  four times before it gives up on it. It counts the 500 answers of a line in memory.
- A 401, 403 or 404 means that the deployment does not trust the machine or has no sender route. The
  owner repairs that, so the send loop keeps every line.

The send loop sends no request during a wait, whatever the receiver stores. In `stopped`,
`GET /health` answers 503, because the owner must repair most causes of that state: a deployment
that does not trust the machine, or a fault of the deployment.

These cases need no answer from ingest:

- The send loop copies a line to `failed/`, with no request, when the line is not a JSON object that
  holds the path `/v1/logs` and an export.
- The send loop leaves the last line of the newest spool file unsent while the line has no line
  break at its end, because the receiver can still be writing that line. In an older spool file, the
  send loop sends a last line with no line break.
- The send loop enters `stopped` and sends nothing when `positions.json` does not parse, or holds an
  offset past the end of its spool file. It reads the file again after each slow wait. The owner
  then repairs the file or deletes it. After a delete, the send loop sends every spool file again
  from its start.

When the forwarder sends an export a second time, the tables that the queries read stay the same,
because
[each fact ID comes from the export's own record](./telemetry.md#one-record-becomes-one-fact), and
the host applies a fact ID once. Ingest drops a body that it stored in the last hour.
[A later resend](../ingest/ingest.md#why-a-fact-id-comes-from-the-signed-body) adds a second copy of
the facts to the fact log, the record of every fact that ingest stored, and changes nothing else.

## Identity and install

`install` makes a P-256 key and a random machine ID in the identity folder,
`PEPYS_FORWARDER_IDENTITY_DIR`, in files that only the machine's user can read. The machine ID is
the subject of each token. It writes a systemd user unit that runs `run`, and prints the machine's
trust document: the issuer name that the owner gave `install`, and the public half of the key. The
owner adds that document to the [folder of trust documents](./telemetry.md#the-sender-route) of the
deployment, and ingest then trusts the machine. The deployment never holds the private half.

`install` enables and starts nothing, and never replaces a key or a machine ID that the identity
folder holds. A second `install` therefore prints the same trust document. For the commands and the
settings, see [Set up a machine](#set-up-a-machine).

The send loop signs a new token for each request. The token's `iat` is earlier than the machine's
clock by a fixed shift, because ingest refuses a token whose `iat` is ahead of its own clock, and
the clock of a PC can run ahead. The header is named `imp-identity` and the claim `imp_name`, as
impz names them, because ingest checks the token with the verifier that checks a token from impz.

The receiver takes an export with no credential, so every process on the machine that reaches the
loopback address can send exports through the forwarder, including the processes of a second user.
Every process of the machine's user can also read the key. Ingest therefore cannot tell the
processes of one machine apart, and tells only one machine from another.

## Set up a machine

On a machine that impz does not run, such as the owner's PC, run `pepys-telemetry-forwarder`, the
forwarder that `@pepys/source-telemetry` ships. It spools each OTLP log export of a coding agent,
and sends it to ingest's [sender route](./telemetry.md#the-sender-route) with an identity token that
the machine signs with its own key.

1. Install the package for the machine's user, and run `install`. It makes the machine's key and ID,
   writes a systemd user unit that it never starts, and prints the machine's trust document, which
   holds its issuer name and public key.

   ```sh
   bun add --global --exact @pepys/source-telemetry@<version>
   pepys-telemetry-forwarder install --issuer study-pc --audience forwarder.pepys.example \
     --ingest-url https://ingest.tailnet.example > study-pc.json
   ```

2. Copy `study-pc.json` into ingest's folder at `PEPYS_TELEMETRY_FORWARDER_ISSUERS`.
3. Run `systemctl --user enable --now pepys-telemetry-forwarder.service` to start the unit.
4. Point the agent's OTLP exporter at `http://127.0.0.1:4318`.

The unit runs `run`, which takes no flags and reads the variables below. `install` writes the last
three into the unit from its flags, and copies each of the first four that is set in its own
environment. A second `run` on the same spool folder exits 1.

| Variable                       | Holds                                                                            | Default                                    |
| ------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------ |
| `PEPYS_FORWARDER_HOST`         | the address the receiver listens on                                              | `127.0.0.1`                                |
| `PEPYS_FORWARDER_PORT`         | the port the receiver listens on                                                 | `4318`                                     |
| `PEPYS_FORWARDER_SPOOL_DIR`    | the spool folder                                                                 | `~/.local/state/pepys-telemetry-forwarder` |
| `PEPYS_FORWARDER_IDENTITY_DIR` | the folder of the private key and the machine's ID, mode 0700                    | `~/.config/pepys-telemetry-forwarder`      |
| `PEPYS_FORWARDER_INGEST_URL`   | the URL of ingest, `https://<host>`; unset, the forwarder only receives          | none                                       |
| `PEPYS_FORWARDER_ISSUER`       | the `issuer` of the trust document; needed with an ingest URL                    | none                                       |
| `PEPYS_FORWARDER_AUDIENCE`     | the deployment's `PEPYS_TELEMETRY_FORWARDER_AUDIENCE`; needed with an ingest URL | none                                       |

The receiver answers `GET /health` on the same port with `{"send":"sending","failed":0}`: the state
of the send loop, and the count of lines that ingest refused for good. It answers 503 when `send` is
`stopped`, and 200 otherwise.

| `send`    | Means                                                                                  |
| --------- | -------------------------------------------------------------------------------------- |
| `off`     | no ingest URL is set; the spool keeps each export for a later `run` with one           |
| `sending` | ingest took the last export                                                            |
| `waiting` | ingest gave no answer, or a 503; the send loop tries again after a short wait          |
| `stopped` | ingest answered 401, 403, 404 or 500; the send loop waits longer before it tries again |
