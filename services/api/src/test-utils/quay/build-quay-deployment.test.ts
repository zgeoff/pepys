import { expect, test } from 'bun:test';
import { buildQuayDeployment } from './build-quay-deployment.ts';

test('it exposes the notice body to MCP clients', () => {
  expect(buildQuayDeployment().mcp.fields).toStrictEqual({ 'quay:notice': ['body'] });
});

test('it exposes no field when asked for none', () => {
  expect(buildQuayDeployment([]).mcp.fields).toStrictEqual({});
});
