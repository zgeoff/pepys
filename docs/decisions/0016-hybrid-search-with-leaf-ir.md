# 0016: Hybrid search with local LEAF-IR embeddings

- Date: 2026-10-22
- Updated: 2026-12-30
- Decided by: the owner
- Status: decided

## Decision

pepys uses LEAF-IR to embed text locally on the CPU and stores the vectors in Turso. It combines
Turso's full-text and vector search rankings with reciprocal rank fusion, and counts meaning for
more than words.

## Why

When people and agents ask plain-text questions about the owner's data, they need exact matches and
matches by meaning. Full-text search finds terms such as identifiers, and vector search finds
related passages. On 8,695 of the owner's pull requests, 120 searches reworded to avoid the title's
words found the right one in the first ten results 39% of the time. Full-text search alone found
13%, and literal matching found none (measured 2026-12).

## Rejected alternatives

| Option                  | Why not                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Full-text search alone  | Full-text search alone misses passages that express the same meaning in different words.                               |
| A hosted embeddings API | LEAF-IR ran locally on a development PC's CPU with synthetic email and queries ([reported November 2026][evaluation]). |

[evaluation]:
  https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/leaf-ir-bun/results.md
