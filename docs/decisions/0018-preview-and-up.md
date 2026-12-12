# 0018: Preview in development and deploy without approval

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

During development, run `pepys preview` to replay a consumer version in a temporary store and see
the diff. Deploy with `pepys up` to replay the consumer version in a fresh store. `pepys up`
switches readers to that store in one atomic step without prompting. It keeps the previous version
for rollback.

See
[how replay and rollback work](../architecture/store/consumer-versions.md#replay-and-publication).

## Why

- Developers need to see what a replay changes.
- Operators need `pepys up` to switch stores as soon as the replay is ready, even when nobody is
  there to approve the switch.
- Readers need to see complete results from the previous version until the switch.

## Rejected alternatives

| Option                                  | Why not                                                   |
| --------------------------------------- | --------------------------------------------------------- |
| Replay separately and wait for approval | An unattended deployment would stall.                     |
| Replay in place                         | Readers would see partially rebuilt tables during replay. |
