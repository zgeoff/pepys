// Whether two parsed JSON values are equal, whatever the order of their keys. The host stores a JSON
// column with its keys sorted, so a stored row differs as text from the same row of a delivery.
export function isSameJSON(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }

  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) {
    return false;
  }

  if (Array.isArray(left) !== Array.isArray(right)) {
    return false;
  }

  const keys = Object.keys(left);

  if (keys.length !== Object.keys(right).length) {
    return false;
  }

  for (const key of keys) {
    if (
      !Object.hasOwn(right, key) ||
      !isSameJSON(Reflect.get(left, key), Reflect.get(right, key))
    ) {
      return false;
    }
  }

  return true;
}
