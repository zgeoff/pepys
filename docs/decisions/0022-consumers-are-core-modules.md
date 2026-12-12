# 0022: Consumers are core modules that read through host-written memory

- Date: 2026-10-24
- Decided by: the owner
- Status: decided

## Decision

Run each consumer as a WASI preview 1 core module. Pass the consumer's input and returned operations
through the module's exported memory. Generate the host and consumer bindings from the consumer's
declarations.

To read a row during a call, the consumer calls a scalar host import that returns the row's byte
length. The consumer then passes a buffer to a second host import. The host writes the row into that
buffer.

## Why

- To join data, scope consumers need to read rows during a call. In the
  [October 2026 spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/host-boundary/results.md#shapes),
  we could read rows during a call only with a core module and host writes.
- Use a fixed calling pattern for each read and export. In the spike, scriptc 0.3.5 emitted core
  modules, and its host imports returned only numbers.
- Before each scriptc upgrade, test that the consumer can read the bytes the host writes into the
  consumer's buffer. In the spike, scriptc 0.3.5 passed a byte buffer as a view of module memory. We
  rely on that behavior, which scriptc does not guarantee.

## Rejected alternatives

| Option                                           | Why not                                                                                                                                                                                |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A component with a WIT world and host writes     | The canonical ABI copies the buffer argument, so the host writes into a copy the consumer cannot see.                                                                                  |
| A component with a WIT world and prefetched rows | To prefetch rows, you need every read key before the call. In the October 2026 spike, we needed a bridge, a canonical ABI allocator and three wasm-tools steps to build the component. |
| A core module with prefetched rows               | To prefetch rows, you need every read key before the call. You can't get those keys from the consumer declarations.                                                                    |
