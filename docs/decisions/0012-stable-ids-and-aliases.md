# 0012: Stable IDs from source database IDs, with aliases

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Form each entity ID as `<source>:<kind>:<id>`, using the source's database ID for `<id>`. Use readable references, URLs, merge commit SHAs and message IDs as aliases for entity IDs. Keep extracted references as written and resolve them through aliases at query time.

## Why

Links that use a database ID still work after a repository rename or login change because the repository or user keeps the same ID. When a name changes, add an alias for the new name and keep the old alias so existing readable references still resolve.

## Rejected alternatives

| Option                              | Why not                                                                    |
| ----------------------------------- | -------------------------------------------------------------------------- |
| readable IDs such as `acme/api#412` | Repository renames and login changes would break links that use those IDs. |
