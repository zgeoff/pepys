---
name: project-ci-design
description:
  "pepys's required checks, and the ci-design rules its main run replaces: the rust and pack jobs
  run on every main run with no slow-tests entry, and host-release may attach a later commit's host
  to a release. Load it beside ci-design before you add or change a workflow, a job or a step in
  pepys."
metadata:
  kind: rule-set
---

# pepys CI design

## Facts

| Fact            | Where                                                                              |
| --------------- | ---------------------------------------------------------------------------------- |
| Test budget     | none                                                                               |
| Required checks | `gh api repos/zgeoff/pepys/rules/branches/main`, the `required_status_checks` rule |

## Departures

Each job below, in [`main.yml`](../../../.github/workflows/main.yml), departs from the "The main
run" or "Releases" section of the `ci-design` skill. Above each job that chex flags, keep the
`chex-allow main-run-shape` comment that gives its reason.

- Run `rust` on every main run, with no `slow-tests` entry. It is the fast Rust check from `pr.yml`,
  which `checks.yml` can't run, so it runs beside `checks`.
- Run `pack` on every main run, with no `slow-tests` entry. `publish` sends the tarballs that `pack`
  made in the same run, so a run that skipped `pack` could release no package.
- Let `host-release` attach the host of a later commit than the tag names, when the tested commit
  holds the tagged one. Merges that land together run once, on the last of them, so the run of the
  tagged commit may never come.
