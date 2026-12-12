# Deploying pepys

Run pepys from the published `@pepys/*` packages and the released host binary. You write a
deployment, a TypeScript file that lists the plug-ins to run. Each plug-in brings consumers, the
code that turns facts into tables. Use this runbook for a first deploy, an upgrade, or recovery from
a failed publish. If you deploy in containers, build your own images. See the
[processes and stores](../architecture/overview.md#processes-and-stores).

## 1. Write the deployment

1. Follow the [README install steps](../../README.md#install). Pin every pepys package you use to
   the same exact version. Declare the plug-ins you intend to run in the deployment file.
2. If you run ingest or the API separately, add entry files that call `serveIngest` or `serveAPI`
   with that deployment. To run [MCP admin commands](./serving-mcp.md#3-add-a-client) on the API's
   auth database, pass `process.argv.slice(2)` to `serveAPI` as `argv`.

## 2. Build the consumers

A different absolute build path can change the compiled bytes and trigger a replay from the first
fact.

1. Use the build tools pinned in [CI](../../.github/workflows/main.yml). Build into the same
   absolute folder on every deploy.

   ```sh
   bunx pepys build <deployment-file> --out <build-folder>
   ```

   Expect `consumers.json` and its WebAssembly files in the build folder. Use them together.

## 3. Fetch the host

Use a Linux x64 machine with glibc 2.35 or later. Wait until you can download both host files from
the release that matches the installed packages. If the release job failed to attach them, follow
[The release has no host](./releasing.md#the-release-has-no-host) and use a complete release for
both packages and host.

1. Download `pepys-host-linux-x64` and `SHA256SUMS` from the
   [GitHub release](https://github.com/zgeoff/pepys/releases) tagged `v<version>` for your installed
   packages.
2. Run `sha256sum -c SHA256SUMS` in the download folder. Expect a passing checksum for
   `pepys-host-linux-x64`. If the checksum fails, fetch both files again from the matching release
   before proceeding.
3. Run `chmod +x pepys-host-linux-x64`. Set `PEPYS_HOST_BIN` to the executable's absolute path
   before starting.

## 4. Start the processes

Anyone who reaches the API listener can read through `/rpc` without credentials. Two ingest
processes can accept the same delivery or miss each other's resync marks. Set the network rules and
stop any old ingest process before starting its replacement.

1. Start the object store, then start s2-lite against its bucket. Keep the bucket across restarts so
   you can replay the fact log.
2. Point ingest and the host at the same S2 endpoint and basin. Set `PEPYS_CONSUMERS` to the build's
   `consumers.json`. Give the host and API the same persistent `PEPYS_STORE_DIR` on one machine so
   the API reads the store the host writes.
3. Keep the API listener private. If you need public MCP access, follow
   [Serving MCP](./serving-mcp.md) and have the owner approve interactive grants. Expose only ingest
   routes that the plug-ins declare public. See [deployment access](../architecture/reads/access.md)
   for the trust boundaries.

### Start every process with one command

1. Run `bunx pepys start <deployment-file>`. Ingest creates the basin and streams before the API
   starts and the host begins replay. An API listener can accept connections before the first replay
   completes.
2. After replay, run a query that reads the deployed consumers. Check the result against a fact you
   expect to see. If startup fails during replay, check for
   [partially published consumers](#recover-from-a-failed-publish) before restarting.

### Start the processes separately

1. Start your ingest entry file. Wait for ingest to listen before starting the host, because ingest
   creates the fact streams.
2. Run `"$PEPYS_HOST_BIN" run --up`. Check that the initial publish succeeds before starting your
   API entry file. Confirm that queries can read the published consumers.

## Deploy a change

Readers can see a mix of consumer versions during an update. If that mix would change query results,
arrange a maintenance window and pause affected queries before publishing.

1. Record the hashes that the consumers' `current` links point to. Copy the old manifest and its
   modules together before rebuilding. Save the deployment settings for rollback.
2. Build into the same absolute folder. If you change package versions, fetch the matching host
   before stopping the old deployment.
3. If your change affects only existing consumers, run `"$PEPYS_HOST_BIN" up` with the live host's
   settings. If you change package versions, ingest, the API, or which consumers run, restart with
   the new deployment in [startup order](#4-start-the-processes).
4. Compare the `current` links with the intended build and check an affected query before reopening
   traffic.

## Recover from a failed publish

The host can publish earlier consumers before `up` reports a later failure, even when you see no
success report. An interrupted swap can leave a stale or missing `current` link. See
[consumer publication](../architecture/store/consumer-versions.md#replay-and-publication).

1. Find the consumer that failed in the host's error message. Compare the `current` links with the
   intended build and any hashes you recorded.
2. If the new build is safe to finish, fix the reported cause. Retry with the same build. Rerun `up`
   if the host stayed running, or restart the deployment if the host stopped. The host repairs
   interrupted links and starts unfinished builds again from the first fact.
3. To restore the earlier versions, follow [the rollback steps](#go-back-to-an-earlier-version).
   Check the links and an affected query before reopening traffic.

## Go back to an earlier version

If you restart with the newer manifest, the host can publish the newer versions again. Keep affected
queries paused until you verify the restored deployment can serve them.

1. Pause automatic restarts while you restore the earlier build. If the update required a restart,
   stop the deployment and restore its earlier settings. If the packages changed, restore their
   matching host. Point `PEPYS_CONSUMERS` at the earlier manifest. Keep the fact log and version
   directories for catch-up.
2. Run `"$PEPYS_HOST_BIN" up` against that manifest with the host's settings. The host catches
   retained versions up from their saved offsets and publishes them. For a single consumer with a
   known previous hash, you can use `up <consumer> --version <previous-hash>` with the same
   settings. If you need to remove a published consumer or the old build cannot publish into the
   mixed store, stop the deployment. Replay the earlier build from the same fact log into a fresh
   store and point the host and API at it. Keep the existing store.
3. If you stopped the deployment, start it in [startup order](#4-start-the-processes). Check that
   the links point to the recorded hashes. Verify an affected query before reopening traffic.
