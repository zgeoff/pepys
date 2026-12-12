# 0005: Compile consumers to WebAssembly with scriptc

- Date: 2026-10-22
- Updated: 2026-10-24
- Decided by: the owner
- Status: decided

## Decision

Compile TypeScript consumers to WebAssembly with scriptc alone. Adapt any consumer that uses
TypeScript outside the subset scriptc supports. Enable `determinism.fences` for every ambient API
and fail the build unless scriptc attests that the module is deterministic.

Run consumers in Wasmtime without network or random imports. Give consumers a constant clock.
Supply facts, rows and content-addressed blobs through the host as the only other inputs. Enforce
ownership in the host on every write.

## Why

- Deny network access and randomness to keep consumers deterministic. At compile time, scriptc
  rejects consumer calls to ambient APIs, including clock, random and process APIs. The constant
  clock gives scriptc's runtime the same time at every startup.
- Use the WebAssembly sandbox so the host can enforce write ownership. The host's WebAssembly
  boundary is independent of the consumer's source language and compiler.

## Rejected alternatives

| Option | Why not |
| --- | --- |
| Run TypeScript directly in Bun | Authors have to keep consumers pure themselves, and consumers can access the network. |
| Compile with jco or ComponentizeJS | In October 2026, the owner chose scriptc and accepted its experimental status. |
| Write consumers in Rust | Authors spend more time writing and revising frequently changed logic in Rust. |
| Omit the clock import | scriptc's runtime reads the clock at startup (observed 2026-10-24). |
