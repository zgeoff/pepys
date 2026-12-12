# 0016: Hybrid search with local LEAF-IR embeddings

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

pepys uses LEAF-IR to embed text locally on the CPU and stores the vectors in Turso. It combines
Turso's full-text and vector search rankings with reciprocal rank fusion.

## Why

People and agents need both exact matches and matches by meaning when they ask plain-text questions
about the owner's data. Full-text search finds terms such as identifiers, and vector search finds
related passages.

## Rejected alternatives

| Option                  | Why not                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Full-text search alone  | It misses passages that express the same meaning in different words.                                                      |
| A hosted embeddings API | LEAF-IR ran locally on a development PC's CPU in an evaluation with synthetic email and queries (reported November 2026). |
