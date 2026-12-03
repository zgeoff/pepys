// The agent-sdk-bump job in pr.yml and main.yml and the host-release job in main.yml run their
// scripts with no install, so @zgeoff/std is absent.
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
