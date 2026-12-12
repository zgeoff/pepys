# 0026: Each credential works only on the listeners it is bound to

- Date: 2026-11-12
- Decided by: the owner
- Status: decided

## Decision

For every API query, present a credential that the listener accepts. Use separate public, tailnet
and cluster listeners, each with its own address and port. Each listener accepts only the credential
type in the table.

| Listener | Caller                              | Credential                                      |
| -------- | ----------------------------------- | ----------------------------------------------- |
| Public   | The owner's MCP clients             | An access token from the API's own OAuth server |
| Tailnet  | Scripts on the owner's PC           | A service token                                 |
| Cluster  | Pods in the cluster that runs pepys | A service token                                 |

Give each caller that uses service tokens its own long, random tokens. For each caller, the owner
chooses which listeners accept all of that caller's service tokens. Add a separate listener for each
additional network route to the API. The API keeps service token digests and applies changes to
tokens and grants without restarting.

Clients can reach the sign-in pages, OAuth endpoints and health check without a query credential.

See [how the running API checks access](../architecture/reads/access.md).

## Why

- Someone with a leaked token can use it only on the listeners it was bound to. The owner can revoke
  one caller's token while other callers keep working.
- Pods need a cluster listener because they cannot sign in with a passkey or use the owner's PC
  tailnet address.
- A process on a cluster node can reach every listener, so the API checks credentials even there.
- Clients sign in and use OAuth to get their first token. The health check reads no data.

## Rejected alternatives

| Option                                                       | Why not                                                                                       |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Share one listener for the tailnet and the cluster.          | Someone could use a leaked pod token from the tailnet or a leaked PC token from a pod.        |
| Read service tokens from an environment variable at startup. | To revoke a token, the owner would have to restart the pod that runs the store's only writer. |
| Rely on network policies and the tailnet alone.              | A process on a cluster node can reach the API despite network policies.                       |
