# 0028: Keep the OAuth database out of backups

- Date: 2026-11-12
- Decided by: the owner
- Status: decided

## Decision

Keep the API's OAuth database outside pepys's object storage buckets and exclude it from all
backups.

## Why

- If the owner loses the database, they can restore MCP access by enrolling one passkey and setting
  up each affected client again.
- After losing the OAuth database, the owner still has every ingested fact in the fact log.

## Rejected alternatives

| Option                                                 | Why not                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Copy the OAuth database to R2 with each bucket backup. | The owner would store the OAuth client list and token hashes in one more place. |
