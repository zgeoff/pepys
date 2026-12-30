import { checkDeployment, defineDeployment } from '@pepys/kit';
import type { CheckedDeployment } from '@pepys/kit';
import invariant from 'tiny-invariant';
import { quayPlugin } from './quay-plugin.ts';

// The checked deployment of the quay plug-in, with the MCP exposure of its body field, or without.
export function buildQuayDeployment(fields: readonly string[] = ['body']): CheckedDeployment {
  const checked = checkDeployment(
    defineDeployment({
      name: 'quay',
      plugins: [quayPlugin],
      mcp: {
        tools: ['pepys_search'],
        kinds: ['quay:notice'],
        fields: fields.length > 0 ? { 'quay:notice': fields } : {},
      },
    }),
  );

  invariant(checked.ok, 'the quay deployment is valid');

  return checked.value;
}
