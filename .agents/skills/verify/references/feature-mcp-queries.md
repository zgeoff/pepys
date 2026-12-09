# mcp-queries

An agent with no person present calls pepys's queries as MCP tools at the API's `/mcp`. It signs in
as a service client, trading the client's ID and secret for an access token at the API's OAuth
server, and calls the core queries and each plug-in's queries as tools.

## Sub-features

- service sign-in: a client in the API's service-token file gets an access token, and `/mcp` takes
  it. `bun verify up` mints a client for the run, and the `mcp` commands sign in for you.
- tool list: `/mcp` lists `get_entity`, `neighbourhood` and each plug-in's queries, such as
  `github_pull_request_delivery`, `telemetry_session_model_requests` and the logbook plug-in's
  `logbook_harbour_voyages`.
- tool call: a call runs the same query as `/rpc`. A call that fails, such as one with a missing
  field, comes back as a tool error with the reason.
- the deployed door: the same calls against the deployed pepys, on the `prod` target, as
  [Check the deployed door](prod.md) says.
- owner sign-in: a person grants an MCP client access with a passkey. Can't be driven: no command
  signs in as the owner.

## How a user reaches it

- An agent adds pepys's `/mcp` as an MCP server, signs in, and calls a tool.

## How to drive it

```wringer
bun verify action send-webhook --event opened --number 52 --title 'Sound the channel' --at 2026-10-08T08:00:00Z
bun verify action send-webhook --event merged --number 52 --title 'Sound the channel' --at 2026-10-08T10:00:00Z
bun verify action send-webhook --event released --tag v2.3.0 --at 2026-10-09T08:00:00Z
bun verify action send-telemetry --session s-channel --requests '[{"id":"req_channel_01","model":"model-large","inputTokens":30,"outputTokens":120,"at":"2026-11-12T03:00:00.000Z"}]'
bun verify caught-up
bun verify mcp tools
bun verify mcp call github_pull_request_delivery --args '{"pullRequests":["github:pull_request:1874433061"],"environment":"production"}'
bun verify mcp call telemetry_session_model_requests --args '{"session":"telemetry:session:s-channel","issuer":"harbour-broker","subject":"verify-agent"}'
bun verify mcp call logbook_harbour_voyages --args '{"harbour":"Port Coral"}'
```

- Pass a tool's input as a JSON object in `--args`. `mcp tools` gives each tool's input fields.
- `logbook_harbour_voyages` lists the voyages that
  [entity-neighbourhood](feature-entity-neighbourhood.md) sends. Send one first to see a voyage in
  it.
- To see a tool error, call a tool with a field left out.

## Gotchas

- `mcp tools` marks each tool `inReadTools`. `false` means the tool is missing from the target's
  `readTools` list in [`constants.ts`](../../../../scripts/verify/constants.ts), and `prod` refuses
  to call it. Report that as a failure of the feature.
