# mcp-queries

Sign in as a service client and check which tools the deployment exposes at `/mcp`.

## Sub-features

- service sign-in: a client in the API's service-token file gets an access token, and `/mcp` takes
  it. `bun verify up` mints a client for the run, and the `mcp` commands sign in for you.
- Check that the local deployment lists six exploration tools, one GitHub tool and two telemetry
  tools. RPC queries such as `get_entity` must stay off this list.
- Read the summary and check a total against individual records. Omit a required field to see a tool
  error.
- the deployed door: the same calls against the deployed pepys, on the `prod` target. See
  [Check the deployed door](prod.md).
- owner sign-in: a person grants an MCP client access with a passkey. Can't be driven: no command
  signs in as the owner.

## How a user reaches it

- An agent adds pepys's `/mcp` as an MCP server, signs in, and calls a tool.

## How to drive it

```wringer
bun verify action send-webhook --event opened --number 52 --title 'Sound the channel' --at 2026-10-08T08:00:00Z
bun verify action send-telemetry --session s-channel --requests '[{"id":"req_channel_01","model":"model-large","inputTokens":30,"outputTokens":120,"at":"2026-11-12T03:00:00.000Z"}]'
bun verify caught-up
bun verify mcp tools
bun verify mcp call pepys_github_delivery --args '{"pullRequests":["github:pull_request:1874433061"],"environment":"production"}'
bun verify mcp call pepys_telemetry_usage --args '{"session":"telemetry:session:s-channel"}'
bun verify mcp call pepys_telemetry_requests --args '{"session":"telemetry:session:s-channel","limit":1}'
bun verify mcp call pepys_get --args '{"entity":"acme/harbour#52"}'
```

- Pass a tool's input as a JSON object in `--args`. `mcp tools` gives each tool's input fields.
- Search for a voyage by title with `pepys_search`, then check its citation with `pepys_path`. Send
  a voyage first as in [entity-neighbourhood](feature-entity-neighbourhood.md).
- To see a tool error, call a tool with a field left out.
- Check search by meaning with words the title doesn't hold. Send a pull request titled
  `Raise the sea wall`, run `caught-up`, and call
  `bun verify mcp call pepys_search --args '{"query":"flood defences"}'`. Expect that pull request
  first, with `match` `similar`. The index fills up to 30 seconds after `caught-up`, so call again
  when the pull request is missing. A search for `acme/harbour#<number>` lists that pull request
  first, with `match` `text`.

## Gotchas

- `mcp tools` marks each tool `inReadTools`. `false` means the tool is missing from the target's
  `readTools` list in [`constants.ts`](../../../../scripts/verify/constants.ts), and `prod` refuses
  to call it. Report that as a failure of the feature.
