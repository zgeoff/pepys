# 0022: Consumers are core modules that read through host-written memory

- Date: 2026-10-24
- Decided by: the owner
- Status: decided

## Decision

Run each consumer as a WASI preview 1 core module. Pass the consumer's input and returned operations through the module's exported memory. Generate the host and consumer bindings from the consumer's declarations.

To read a row during a call, the consumer calls a scalar host import that returns the row's byte length. The consumer then passes a buffer to a second host import. The host writes the row into that buffer.

## Why

- Scope consumers need to read rows during a call to join data. In the October 2026 spike, we could read rows during a call only with a core module and host writes.
- In that spike, scriptc 0.3.5 emitted core modules, and its host imports returned only numbers. We use a fixed calling pattern for each read and export.
- In the spike, scriptc 0.3.5 passed a byte buffer as a view of module memory. We rely on that behavior without a guarantee from scriptc. Before each scriptc upgrade, test that the consumer can read the bytes the host writes into the consumer's buffer.

## Rejected alternatives

| Option | Why not |
| --- | --- |
| A component with a WIT world and host writes | The canonical ABI copies the buffer argument, so the host writes into a copy the consumer cannot see. |
| A component with a WIT world and prefetched rows | To prefetch rows, you need every read key before the call. In the October 2026 spike, we needed a bridge, a canonical ABI allocator and three wasm-tools steps to build the component. |
| A core module with prefetched rows | To prefetch rows, you need every read key before the call. The consumer declarations omit those keys. |
