# Choose what an agent can read

Applications use the [typed API](api.md). To let an agent explore a deployment, list the tools,
entity kinds and source fields it can read. Without `mcp`, the agent sees no tools. Keep the
[OAuth settings](oauth-server.md) in place.

```ts
import { coreToolNames, defineDeployment } from '@pepys/kit';
import { githubPlugin } from '@pepys/source-github';
import { buildTelemetryTools, telemetryPlugin } from '@pepys/source-telemetry';

const reports = buildTelemetryTools({ quay: { issuer: 'harbour', subject: 'pier' } });
const telemetry = { ...telemetryPlugin, tools: [reports.usage, reports.requests] };

export const deployment = defineDeployment({
  name: 'harbour',
  plugins: [githubPlugin, telemetry],
  mcp: {
    tools: [
      ...coreToolNames,
      'pepys_github_delivery',
      'pepys_telemetry_usage',
      'pepys_telemetry_requests',
    ],
    kinds: ['github:pull_request', 'github:release'],
    fields: { 'github:pull_request': ['body'] },
  },
});
```

Review each specialist tool's output before enabling it. In this example the agent can read
telemetry reports even though it cannot explore individual telemetry entities. The kind and field
lists limit the six exploration tools. They do not restrict the tables a specialist reads or the
summary a plug-in publishes.

## Follow evidence

| When the agent needs to | Call                | Supply                                                                                          |
| ----------------------- | ------------------- | ----------------------------------------------------------------------------------------------- |
| Find a starting point   | `pepys_search`      | Literal text in a title, alias or search column, with optional source, kind and UTC time bounds |
| Read a summary          | `pepys_get`         | An entity ID or alias, such as `coast/log#7`                                                    |
| Discover direct links   | `pepys_connections` | The starting entity                                                                             |
| List a group            | `pepys_related`     | The starting entity, relationship, direction and optional kind                                  |
| Connect two records     | `pepys_path`        | Both endpoints. Set `includeHubs` to follow high-volume relationships                           |
| Read source text        | `pepys_inspect`     | The entity and one field listed by `pepys_get`                                                  |

Check `skippedSources` before treating an empty result as complete. A neighbour marked `unresolved`
has a link but no visible row. When a path search reaches three hops or its limit of 1,000 link
reads, choose closer endpoints. A link carries its origin and confidence in the path.

For lists, ask for 1 to 20 matches with `limit`. The default is 10. Repeat the filters with `cursor`
set to `nextCursor` until that field disappears. A page can be shorter than requested because each
logical answer must fit in 12,000 bytes of compact UTF-8 JSON. A client may receive both text and
structured copies.

Treat pages as live reads. Rankings can change between calls. Restart without a cursor when consumer
versions change or the inspected text changes.

## Ask a specialist

- Call `pepys_github_delivery` with up to 20 pull request references, an environment and optionally
  a target. A null delivery means no matching record. A null milestone means Pepys lacks evidence
  for that step.
- Give `pepys_telemetry_usage` a session or a UTC period with an inclusive start and exclusive end.
  Choose a sender by its configured name if several match. Group by model, product or hour. Totals
  cover every group.
- Use `pepys_telemetry_requests` to check individual prices and token counts. Filter by model or
  minimum uncached input tokens. Keep turn costs separate from recorded request prices. A missing
  price leaves the known request total a lower bound.

## Write a plug-in

Declare entity views as usual. For richer summaries, pass `definePresentation` the consumer, view
kind, searchable text or numeric columns, a `summary` function and a map of fields. Give each field
a description and a reader that returns text or null. Keep long text in fields. For readable links,
set `forward` and `reverse` on `defineLinkType`.

Use `defineTool` with a name of the form `pepys_<plugin>_<action>`. Give it a description, plain Zod
object schemas for input and output, the consumers it reads, and an instruction in `narrow` for an
answer too large to send. Describe every input. In `guidance`, key each sentence about another tool
by that tool's name so agents see it only when they can call it.

For a paged tool, declare `page.item` and `page.key` as schemas. Return the fixed metadata in
`output`, the full match count in `total` and a list of `{ item, key }` in `rows`. Use the full sort
key, including a stable tie-breaker. Read up to `call.input.limit + 1` rows strictly after
`call.after`, which is undefined on the first call. The API keeps whole rows and resumes after the
last one it sent. Share the calculation with RPC through a helper. Only unpaged definitions can go
in both arrays.
