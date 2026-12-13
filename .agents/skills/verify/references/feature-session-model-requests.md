# session-model-requests

A coding agent's harness exports its OpenTelemetry logs to ingest, with a token that proves which
machine sent them. pepys stores each model request the export holds, and a tool lists the model
requests of one session from one sender, with their models, token counts and costs.

## Sub-features

- logs export: ingest takes an OTLP logs export at `/v1/logs`, checks the route's bearer token and
  the sender's identity token, and turns each Claude Code `api_request` record into a fact.
- model requests: the `telemetry_model_request` consumer keeps one row per request ID, so a request
  sent again stays one request. It stores a missing cost as empty, never 0.
- incomplete request: the consumer skips a request that lacks a model or a token count. Can't be
  driven: `send-telemetry` fills a missing cache token count with 0, so every request it sends has
  them all.
- session query: `telemetry_session_model_requests` lists a session's requests, oldest first, for
  the issuer and subject that proved the export. Another sender's requests stay out.
- Codex events: a Codex request or turn cost becomes a request or a `telemetry_turn_cost` row. Can't
  be driven: `send-telemetry` sends only Claude Code requests.
- metrics, traces and the forwarder route: ingest takes `/v1/metrics` and `/v1/traces` and stores
  nothing, and `/forwarded/v1/logs` takes a machine's forwarded export. Can't be driven: no action
  sends to them.
- proof refusal: ingest refuses an export with a missing or wrong token. Can't be driven: the action
  always signs, and the `http` driver reaches only the API.

## How a user reaches it

- The harness posts each export to `/v1/logs`. The owner sees nothing until a tool reads.
- Call `telemetry_session_model_requests` through `/rpc`. On MCP, check totals through
  `pepys_telemetry_usage` and individual requests through `pepys_telemetry_requests`.

## How to drive it

```wringer
bun verify action send-telemetry --session s-reef --requests '[{"id":"req_reef_01","model":"model-large","inputTokens":12,"outputTokens":210,"cacheReadTokens":900,"costUsd":0.4,"at":"2026-11-11T02:20:00.000Z"},{"id":"req_reef_02","model":"model-small","inputTokens":40,"outputTokens":15,"at":"2026-11-11T02:30:00.000Z"}]'
bun verify caught-up
bun verify query session-requests --session telemetry:session:s-reef --issuer harbour-broker --subject verify-agent
```

- Read the session before the send, and see no requests. `send-telemetry` takes the bare session
  name and returns the session's entity ID. Query with that ID.
- Leave `costUsd` off one request to see what pepys stores for a request with no cost.
- To see the sender check, query the same session with another `--issuer`, and see no requests.
- To see one row per request, send the same request ID again, and read the session again.

## Gotchas

- A request's ID is its fact's ID, whatever the session. A request ID that an earlier check sent, in
  any session, is stored once, so the second session shows no request for it. Give each check its
  own request IDs.

- Each request's ID holds `claude_code.api_request`, the event that Claude Code logs for a model
  request.
