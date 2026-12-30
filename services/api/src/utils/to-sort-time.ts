// A UTC timestamp in a form whose text order is its time order.
export function toSortTime(value: string): string {
  return value
    .replace(/Z$/u, '')
    .replace(/(?<fraction>\.\d*?)0+$/u, '$<fraction>')
    .replace(/\.$/u, '');
}
