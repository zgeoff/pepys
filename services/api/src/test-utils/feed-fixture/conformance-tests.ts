// The conformance tests that read a JSON stream: the fixture fills each stream, and the production
// route answers the read. The suite's other read tests make a text or binary stream, which a feed
// of State Protocol messages never serves.
export const conformanceTests: readonly string[] = [
  'Offset Validation and Resumability should return correct tail offset for offset=now',
  'Offset Validation and Resumability should return empty JSON array for offset=now on JSON streams',
  'SSE Mode should accept live=sse query parameter for application/json',
  'SSE Mode JSON SSE catch-up pairs every data event with a control event',
  'SSE Mode should wrap JSON data in arrays for SSE and produce valid JSON',
  'SSE Mode should handle JSON payloads with embedded newlines safely',
  'SSE Mode should NOT include Stream-SSE-Data-Encoding header for application/json streams',
  'JSON Mode should handle content-type with charset parameter',
  'JSON Mode should wrap single JSON value in array',
  'JSON Mode should store arrays as single messages',
  'JSON Mode should concatenate multiple appends into single array',
  'JSON Mode should handle mixed single values and arrays',
  'JSON Mode should handle various JSON value types',
  'JSON Mode should preserve JSON structure and nesting',
  'JSON Mode should work with client json() iterator',
  'JSON Mode should store nested arrays as single messages',
  'JSON Mode should store arrays as values when double-wrapped',
  'JSON Mode should store primitive arrays as single messages',
  'JSON Mode should handle mixed batching - single values, arrays, and nested arrays',
];
