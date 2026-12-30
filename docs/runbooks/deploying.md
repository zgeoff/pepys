# Deploying pepys

For a first deploy, an upgrade, or recovery from a failed publish, run pepys from the published
`@pepys/*` packages and the released host binary. In a TypeScript deployment file, list the plug-ins
to run. Each plug-in includes consumers that turn facts into tables. If you deploy in containers,
build your own images. See the
[processes and stores](../architecture/overview.md#processes-and-stores).

## 1. Write the deployment

1. Follow the [README install steps](../../README.md#install). Pin all pepys packages to one exact
   version in `package.json`. List plug-ins in the deployment file.
2. If you run ingest or the API separately, add entry files that call `serveIngest` or `serveAPI`
   with that deployment. To run [MCP admin commands](./serving-mcp.md#3-add-a-client) on the API's
   auth database, pass `process.argv.slice(2)` to `serveAPI` as `argv`.

## 2. Build the consumers

If you move the build folder, you can change the compiled bytes and trigger a replay from the first
fact without changing the consumer code.

1. Use the versions of Zig and wasm-tools pinned in [CI](../../.github/workflows/main.yml). Put both
   on `PATH` or set `PEPYS_ZIG_BIN` and `PEPYS_WASM_TOOLS_BIN`. Build into the same absolute folder
   on every deploy.

   ```sh
   bunx pepys build <deployment-file> --out <build-folder>
   ```

   Expect `consumers.json` and its WebAssembly files in the build folder. Use them together.

## 3. Fetch the host

Use a Linux x64 machine with glibc 2.35 or later. Wait until you can download both host files from
the release that matches the installed packages.

1. Download `pepys-host-linux-x64` and `SHA256SUMS` from the
   [GitHub release](https://github.com/zgeoff/pepys/releases) tagged `v<version>` for your installed
   packages.
2. Run `sha256sum -c SHA256SUMS` in the download folder to verify the binary's bytes. Expect
   `pepys-host-linux-x64: OK`. If the check fails, download both files again from the same release.
3. Run `chmod +x pepys-host-linux-x64`. Set `PEPYS_HOST_BIN` to the executable's absolute path
   before starting.

## 4. Start the processes

Set the network rules before you start the processes. Anyone who reaches the API listener can read
through `/rpc` without credentials. Stop any old ingest process before starting its replacement,
because two ingest processes can accept the same delivery or miss each other's resync marks.

1. Start the object store, then start s2-lite against its bucket. Keep the bucket across restarts so
   you can replay the fact log.
2. Set `PEPYS_S2_ENDPOINT`, `PEPYS_S2_BASIN`, and `PEPYS_S2_ACCESS_TOKEN` for ingest and the host.
   Set the plug-ins' required variables. For GitHub, set `PEPYS_GITHUB_WEBHOOK_SECRET`,
   `PEPYS_GITHUB_APP_ID`, and `PEPYS_GITHUB_APP_PRIVATE_KEY`. Set `PEPYS_CONSUMERS` to the build's
   `consumers.json` for the separate host. Give the host and API the same persistent
   `PEPYS_STORE_DIR` on one machine.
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

1. Run `bun <ingest-entry-file>`. Wait for ingest to listen before starting the host.
2. Run `"$PEPYS_HOST_BIN" run --up`. Wait for the host to report `swapped` or
   `no swap, the version is current` for each consumer.
3. Run `bun <api-entry-file>`. Confirm that queries can read the published consumers.

## Turn on search by meaning

Without these steps, `pepys_search` lists only the records that hold the query. See
[search](../architecture/reads/search.md) for what they add.

1. Download the model into a folder that the API can read. Expect four files, about 24 MB.

   ```sh
   bunx pepys search-model <model-folder>
   ```

2. In the environment that starts the API process, set `PEPYS_SEARCH_MODEL_DIR=<model-folder>` and
   `ORT_DISABLE_TELEMETRY=1`. The ONNX runtime reads the environment that the process started with,
   so setting the variable in JavaScript never reaches the runtime, and the API refuses to start
   without `ORT_DISABLE_TELEMETRY=1`.
3. Give the API write access to `PEPYS_STORE_DIR`, where it keeps `search.db`.
4. Start the API, after you stop the one it replaces, because two API processes can't both hold
   `search.db`. The API serves while the first pass fills the index, and similar records appear as
   the pass commits them.

A record kind stays out of the index unless the deployment lists the kind in `mcp.kinds` and its
presentation's `searchField` in `mcp.fields`.

### Compile the API with search by meaning

A compiled API binary can't hold the ONNX runtime's shared library. Ship `onnxruntime_binding.node`
and `libonnxruntime.so.1` beside each other on disk, and point the bundled loader at them with
`process.dlopen`. This build script does both, for an API entry file `serve-api.ts` on Linux x64.
Keep any other plug-in your build passes, such as one for the Turso addon.

```ts
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { BunPlugin } from 'bun';

const load =
  'require(`../bin/napi-v6/${process.platform}/${process.arch}/onnxruntime_binding.node`)';
const loadBesideBinary = `((loaded) => {
  process.dlopen(loaded, require('node:path').join(require('node:path').dirname(process.execPath), 'onnxruntime_binding.node'));

  return loaded.exports;
})({ exports: {} })`;

const onnxRuntimeOnDisk: BunPlugin = {
  name: 'onnx-runtime-on-disk',
  setup(build) {
    build.onLoad({ filter: /[\\/]onnxruntime-node[\\/]dist[\\/]binding\.js$/ }, async (args) => {
      const source = await Bun.file(args.path).text();

      if (!source.includes(load)) {
        throw new Error(`the ONNX runtime loads its binding another way now: ${args.path}`);
      }

      return { loader: 'js', contents: source.replace(load, () => loadBesideBinary) };
    });
  },
};

await Bun.build({
  entrypoints: ['serve-api.ts'],
  compile: { outfile: 'dist/pepys-api' },
  plugins: [onnxRuntimeOnDisk],
});

// the two shared libraries sit beside the binary
const api = dirname(Bun.resolveSync('@pepys/api', process.cwd()));
const runtime = dirname(Bun.resolveSync('onnxruntime-node/package.json', api));

await mkdir('dist', { recursive: true });

for (const file of ['onnxruntime_binding.node', 'libonnxruntime.so.1']) {
  await copyFile(join(runtime, 'bin/napi-v6/linux/x64', file), join('dist', file));
}
```

A compiled API without `PEPYS_SEARCH_MODEL_DIR` starts with no runtime on disk.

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

If `up` reports a failure, check for any consumers the host published before the failure. The host
can publish them without reporting success. Check for stale or missing `current` links after an
interrupted swap. See
[consumer publication](../architecture/store/consumer-versions.md#replay-and-publication).

1. Find the consumer that failed in the host's error message. Compare the `current` links with the
   intended build and any hashes you recorded.
2. If the new build is safe to finish, fix the reported cause. Retry with the same build by running
   `up` again if the host stayed running, or by restarting the deployment if the host stopped. The
   host repairs interrupted links and starts unfinished builds again from the first fact.
3. To restore the earlier versions, follow [the rollback steps](#go-back-to-an-earlier-version).
   Check the links and an affected query before reopening traffic.

## Go back to an earlier version

Keep affected queries paused until you verify that the restored deployment can serve them. If you
restart with the newer manifest, the host can publish the newer versions again.

1. Pause automatic restarts while you restore the earlier build. If the update required a restart,
   stop the deployment and restore its earlier settings. If the packages changed, restore their
   matching host. Point `PEPYS_CONSUMERS` at the earlier manifest. Keep the fact log and version
   directories for catch-up.
2. Run `"$PEPYS_HOST_BIN" up` against that manifest with the host's settings. Allow time and disk
   space to replay all facts for each version whose database the host deleted. For a single consumer
   with a known previous hash, you can use `up <consumer> --version <previous-hash>` with the same
   settings. If you need to remove a published consumer or the old build cannot publish into the
   mixed store, stop the deployment. Replay the earlier build from the same fact log into a fresh
   store and point the host and API at the fresh store. Keep the existing store.
3. If you stopped the deployment, start it in [startup order](#4-start-the-processes). Check that
   the links point to the recorded hashes. Verify an affected query before reopening traffic.
