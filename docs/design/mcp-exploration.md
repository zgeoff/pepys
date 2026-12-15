# Explore Pepys through MCP

This release replaces every MCP name and ends automatic publication of RPC queries. An agent can
start with a title, follow connections across sources and inspect the evidence behind a total. A
plug-in author gets that exploration for every entity view and can add a specialist tool when a
question would otherwise take hundreds of calls. Applications can still read whole datasets through
the [typed API](../architecture/overview.md#query-answers-and-access).

## Shape

A plug-in author can register the same unpaged procedure for both callers when one answer suits
both.

```mermaid
flowchart LR
  agent[Agent] --> tools[Tools the deployment exposes]
  tools --> core[Six exploration procedures]
  tools --> specialist[Plug-in procedures]
  core --> views[Entities and links]
  core --> presentation[Plug-in summaries and fields]
  specialist --> queries[Shared calculations]
  apps[Applications] --> rpc[RPC procedures] --> queries
  queries --> tables[Consumer tables]
  presentation --> tables
  views --> tables
```

## Contracts

### Declare a tool

```ts
// @pepys/kit
const usage = defineTool({
  name: 'pepys_telemetry_usage',
  description:
    'Summarises model usage and recorded costs for a session or period. Use it to compare models or locate a spike. When prices are missing, you get a lower bound and a count of unpriced requests.',
  guidance: { pepys_telemetry_requests: 'For individual requests, use pepys_telemetry_requests.' },
  input: usageInput,
  output: usageTotals,
  page: { item: usageGroup, key: groupKey },
  narrow: 'Choose a shorter period or a single session.',
  reads: [requests, turnCosts],
  handler: readUsage,
});

definePlugin({
  name: 'telemetry',
  // …existing fields
  queries: [sessionModelRequests],
  tools: [usage, requestPage],
  presentations: [sessionPresentation],
});
```

- For unpaged tools, use the typed `defineQuery` contract. Reject paged definitions in `queries` so
  the RPC client always sees the full declared output. Share their calculations through ordinary
  functions.
- List every consumer a specialist needs in `reads`. Map a missing consumer to an unavailable
  report. For clarification, let a tool handler throw a kit `ToolInputError` with a correction and
  optional visible choices. Map it to a bounded tool error.
- Register `queries` on RPC and `tools` on MCP. Neither transport calls the other.
- Generate MCP tools from typed procedures with the existing read-only annotations and
  authentication. Keep the existing core RPC reads available to applications.
- Name a specialist tool `pepys_<plugin>_<action>` and require snake case for plug-ins declaring
  tools. Reserve the six core names. Reject duplicate names on each transport. Across transports,
  accept a shared name only for the same definition. Check missing consumers and plain Zod object
  schemas without transforms as for queries.
- Describe what the agent gets, when to call, which available tool answers a different question and
  what limits apply. Describe each field with its format, an example or enum and any default.
- Append each guidance sentence only when its key names an enabled tool. Require descriptions on
  every public input property recursively, including generated inputs, and review their meaning and
  examples by hand.
- A plug-in with only tools can read other plug-ins' declared consumers. Supply those declarations
  at deployment assembly. Keep source-specific joins out of core.

### Present an entity

```ts
// @pepys/kit infers the row from the consumer and its entity view.
const pullRequest = definePresentation({
  consumer: githubPullRequestConsumer,
  kind: 'github:pull_request',
  search: ['number'],
  summary: (row) => ({ state: row.state, mergedAt: row.merged_at }),
  fields: {
    body: {
      description: 'The description the author supplied.',
      read: (row) => readBody(row.payload),
    },
  },
});

definePlugin({ name: 'github', presentations: [pullRequest] /* …existing fields */ });

// @pepys/kit extends a link declaration.
defineLinkType({
  // …existing fields
  forward: 'includes',
  reverse: 'included in',
});
```

- Accept one presentation per declared view from its owning plug-in. Allow text and numeric search
  columns. Return strings, numbers, booleans or null in summaries and text or null from field
  readers. Treat null as missing. Keep references in the shared view and links so core can filter
  them. Merge labels per direction before deduplicating declarations. Reject conflicting explicit
  labels.
- Return the shared ID, kind, title and available URL, actor and update time for `get`. Add the
  author's scalar summary under `details`. List inspectable field names and descriptions.
- Without a presentation, use the shared view alone. Without labels, use the link type and
  direction. Inspect only declared fields. Mark outside text with its source.
- Keep these functions in the API process. Changing presentation alone leaves consumer versions and
  stored facts intact.

### Choose what agents can see

```ts
// @pepys/kit
defineDeployment({
  name: 'work',
  plugins: [github, telemetry, reports],
  mcp: {
    // Grant the spend report separately. It includes totals from hidden telemetry.
    tools: ['pepys_search', 'pepys_get', 'pepys_inspect', 'pepys_reports_spend'],
    kinds: ['github:pull_request'],
    fields: { 'github:pull_request': ['body'] },
  },
});
```

- Omitting `mcp` disables tools. When present, require all three lists. Allow declared kinds from
  families and views, including kinds with no row. Reject unknown names and fields, including fields
  on hidden kinds. Empty lists expose nothing.
- Apply the tool list to discovery and invocation. Apply kind visibility before matching, counting
  or traversing, including aliases, actor references, unresolved IDs and intermediate hops. Treat
  hidden and absent records alike.
- Intersect the field list with the author's declarations for inspection and field discovery. Keep
  summary fields distinct from inspectable fields.
- Treat each enabled specialist calculation as a separate grant to publish its declared answer. The
  author can aggregate hidden sources. Review that output explicitly before enabling it.
- When inspection is disabled, return an empty field list. Update the deployment's verification list
  with the exposed names.

### Explore

```ts
// @pepys/api. A separate deployment exposes all six tools for dock records.
await pepys_search({ query: 'harbour' });
// → { items: [{ id: 'dock:trip:7', kind: 'dock:trip', title: 'Harbour trial' }], total: 1, live: true }
await pepys_get({ entity: 'dock:trip:7' });
// → { id: 'dock:trip:7', kind: 'dock:trip', title: 'Harbour trial', updatedAt: '2026-04-02T10:00:00Z', fields: [{ name: 'log', description: 'The trip log.' }] }
await pepys_connections({ entity: 'dock:trip:7' });
// → { items: [{ relationship: 'dock:crew', direction: 'outgoing', label: 'crewed by', kind: 'dock:person', count: 1, examples: ['Pilot'] }], total: 1, live: true }
await pepys_related({
  entity: 'dock:trip:7',
  relationship: 'dock:crew',
  direction: 'outgoing',
  kind: 'dock:person',
});
// → { items: [{ id: 'dock:person:3', kind: 'dock:person', title: 'Pilot' }], total: 1, live: true }
await pepys_path({ from: 'dock:trip:7', to: 'dock:person:3' });
// → { steps: [{ from: 'dock:trip:7', to: 'dock:person:3', relationship: 'dock:crew', direction: 'outgoing', label: 'crewed by', confidence: 1, origin: 'crew' }] }
await pepys_inspect({ entity: 'dock:trip:7', field: 'log' });
// → { source: 'dock', text: 'Calm seas.', remaining: 0 }
```

- Accept an ID or alias wherever a caller names an entity. For a miss, suggest search. Check all
  visible alias tables. For multiple matches or a skipped table, return a page of known candidates
  with the reason and require an explicit ID or a retry before proceeding.
- Search titles, aliases and declared columns by literal case-insensitive substring. Filter by
  source, kind and update time. Rank exact matches first, then newest first, then ID.
- Count distinct neighbours by relationship, direction and kind with up to three example titles.
  Include hub counts. Let related filter by kind and return matches in ID order.
- Follow links in both directions. Merge duplicates at the highest confidence. Preserve unresolved
  visible neighbours as IDs marked unresolved.
- Return one shortest path with each step's evidence. Break ties by relationship then ID. Skip hubs
  unless requested. Stop at three hops or 1,000 link reads. Report which limit applied and suggest
  narrowing the endpoints.
- Core maps skipped consumers to visible sources using declared view and link kinds. Distinguish a
  complete miss within the requested scope from an incomplete search. Report skipped visible sources
  and unexplored branches. For required data that is unavailable, return an error with the missing
  source and a retry instruction.

### Bound every answer

```ts
// @pepys/kit
await pepys_search({ query: 'trial', limit: 1 });
// → { items: [{ id: 'dock:trip:7', kind: 'dock:trip', title: 'Harbour trial' }], total: 2, live: true, nextCursor: 'page2', skippedSources: ['lake'] }
await pepys_search({ query: 'trial', limit: 1, cursor: 'page2' });
// → { items: [{ id: 'dock:trip:8', kind: 'dock:trip', title: 'Sea trial' }], total: 2, live: true, skippedSources: ['lake'] }

interface PageInput {
  limit?: number; // 10 by default, 1 through 20
  cursor?: string; // omit on the first call
}

interface Page<Item> {
  skippedSources?: string[]; // @pepys/kit adds this to any partial answer
  live: true;
  items: Item[];
  total: number; // matches in the available data
  nextCursor?: string; // present while more matches remain
}
```

- For paged tools, declare the item schema and a key schema in `defineTool` under `page`. The output
  schema covers fixed totals and metadata. The kit adds the page fields and inputs and rejects
  overlapping names.
- Pass the decoded key as `call.after` (absent on the first call). Return
  `{ output, total, rows: [{ item, key }] }` with at most `call.input.limit` matches plus one row to
  detect more. Use the full sort tuple as the key.
- Require plain JSON keys without transforms. The API removes keys and the extra row, and binds the
  cursor to the tool, filters, visible scope and attached versions. Reject malformed cursors before
  calling the handler.
- Apply pages to every list of matches, including groups. Keep totals over the whole selection.
  Repeat filters with the opaque cursor. Reject changed filters or consumer versions with
  instructions to restart.
- Order ties by stable ID or group key. Continue after the last returned key. For inspection,
  continue at a Unicode character boundary and count remaining characters. Bind the cursor to the
  resolved ID, field and digest of the full text. Ask the agent to restart if the record, field or
  text changes.
- Aim for 1,000 tokens in ordinary responses. Cap compact UTF-8 JSON for one logical answer at
  12,000 bytes, including continuation and error information. Measure tokens separately.
- Fit whole rows before issuing a cursor. When even one row or a single answer cannot fit, return
  the author's required `narrow` instruction in a bounded error. Never skip an oversized match.
- Check size at the API boundary after schema validation. Keep the text and structured
  representations equivalent. Measure wire size separately from what the client retains.

### Ask a specialist

```ts
await pepys_github_delivery({ pullRequests: ['forge/map#17'], environment: 'staging' });
// → one result per input with merge, release and deploy times or missing evidence
await pepys_telemetry_usage({ session: 'telemetry:session:reef', groupBy: 'model' });
// → { requests: 1, knownUsd: 0, unpriced: 1, items: [{ model: 'kite', requests: 1, unpriced: 1 }], total: 1, live: true }
await pepys_telemetry_requests({ session: 'telemetry:session:reef', model: 'kite', limit: 5 });
// → { items: [{ id: 'telemetry:model_request:91', model: 'kite', at: '2026-04-02T09:00:00Z', inputTokens: 72, outputTokens: 18, costUsd: null }], total: 1, live: true }
await pepys_boxxy_cost({ item: 'boxxy:item:42' });
// → attributed spend by attempt, total and missing prices
await pepys_boxxy_timeline({ item: 'boxxy:item:42', environment: 'staging' });
// → stages, rework, waiting and delivery evidence
await pepys_boxxy_compare({ from: '2026-04-01', until: '2026-04-08', rankBy: 'cost' });
// → a page of work items ranked by descending cost
```

- GitHub accepts up to 20 references and an optional target. Distinguish missing pull requests from
  changes awaiting release or deployment.
- Supply the telemetry tools at deployment assembly with a map from unique sender names to trusted
  issuer and subject pairs. Accept a session or a UTC period. Match both identity columns on
  requests and turn costs before grouping.
- Resolve one configured sender with matching data automatically. For several, require `sender` from
  the matching names. For none, report no matching records from configured senders. Test two senders
  reporting the same session. A session needs no entity row.
- Group usage by model, product or hour. Filter requests by time, model and minimum input tokens.
  Keep turn costs separate from request prices and count missing evidence once.
- The private work plug-in owns attribution and settlement rules. Rank items first merged in the
  period by cost, duration or rework. Preserve unknown values and label partial costs as lower
  bounds.
- Use inclusive starts and exclusive ends in UTC. Order equal ranks by item ID and put unknowns
  last.

## Constraints

- Keep facts replayable.
- Before release, install local tarballs into the private deployment and exercise a tool-only
  plug-in alongside one with no presentation.
- Check the private plug-in against the generation of the work service that emits facts. Report
  missing coverage when the service supplies none.
- Compare fresh agents on the same frozen data before and after the change. Ask them to find a
  delivery, rank rework, explain a usage spike and trace a connection without naming tools.
- Check answers against stored evidence. Record missing qualifications, calls, tool choices, total
  and peak result tokens, and whether the agent can reach the source evidence.
- In `@pepys/testing`, exercise long sessions, a large body, dense links, hidden kinds and missing
  prices. Check page boundaries and the final encoded size through MCP.

## Decisions

The owner wants generic exploration in core, source knowledge in plug-ins and private analysis
across sources. The owner accepts a breaking release with no compatibility aliases.

## Designer's calls and assumptions

- Count bytes so the API can enforce the limit without a tokenizer for each model. Compare the
  largest result with the target of 4,000 tokens.
- Start with literal search so an author can expose a new source without building an index.

## Accepted risks

An agent paging through live updates can see a changed order. The agent can see `live: true` and
repeat the query for a fresh ranking.

## Builder decides

Choose the internal query helpers, cursor encoding, file layout, fixture layout and exact error
wording.

## Out of scope

Changing storage, exposing arbitrary SQL and adding a model to write summaries.
