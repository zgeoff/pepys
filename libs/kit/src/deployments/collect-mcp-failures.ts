import { z } from 'zod';
import { coreToolNames } from '../tools/core-tool-names.ts';
import type { Deployment, DeploymentFailure } from './types.ts';

const namesSchema = z.array(z.string());

const exposureSchema = z.object({
  tools: namesSchema,
  kinds: namesSchema,
  fields: z.record(z.string(), namesSchema),
});

export function collectMCPFailures(deployment: Deployment): DeploymentFailure[] {
  const plugins = deployment.plugins;
  const mcp = deployment.mcp;
  const issues: string[] = [];

  if (mcp !== undefined && !exposureSchema.safeParse(mcp).success) {
    return [{ kind: 'invalid-mcp', message: 'Provide tools, kinds and fields for MCP.' }];
  }

  const names = new Set<string>(coreToolNames);

  const queries = new Map(
    plugins.flatMap((plugin) => plugin.queries.map((query) => [query.name, query] as const)),
  );

  const kinds = new Set<string>(plugins.flatMap((plugin) => plugin.entityKinds));
  const fields = new Map<string, Set<string>>();
  const labels = new Map<string, string>();

  for (const plugin of plugins) {
    for (const query of plugin.queries) {
      if (names.has(query.name) && coreToolNames.some((name) => name === query.name)) {
        issues.push(`Reserved query name ${query.name}`);
      }

      if ('page' in query) {
        issues.push(`Paged tool cannot serve RPC: ${query.name}`);
      }
    }

    for (const link of plugin.consumers.flatMap((consumer) => consumer.links)) {
      for (const direction of ['forward', 'reverse'] as const) {
        const label = link[direction];

        if (label === undefined) {
          continue;
        }

        const key = `${link.name} ${direction}`;

        if (labels.has(key) && labels.get(key) !== label) {
          issues.push(`Conflicting labels for ${key}`);
        }

        labels.set(key, label);
      }
    }

    for (const presentation of plugin.presentations) {
      const view = presentation.consumer.entityViews.find(
        (entry) => entry.kind === presentation.kind,
      );

      if (
        !view ||
        !plugin.consumers.includes(presentation.consumer) ||
        fields.has(presentation.kind)
      ) {
        issues.push(`Invalid or duplicate presentation for ${presentation.kind}`);
        continue;
      }

      fields.set(presentation.kind, new Set(Object.keys(presentation.fields)));

      if (
        presentation.searchField !== undefined &&
        !Object.hasOwn(presentation.fields, presentation.searchField)
      ) {
        issues.push(`Invalid search field ${presentation.searchField}`);
      }

      for (const name of presentation.search ?? []) {
        const kind = presentation.consumer.tables[view.table]?.columns[name]?.kind;

        if (kind !== 'text' && kind !== 'integer' && kind !== 'real') {
          issues.push(`Invalid search column ${name}`);
        }
      }
    }

    for (const tool of plugin.tools) {
      if (
        !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u.test(plugin.name) ||
        !tool.name.startsWith(`pepys_${plugin.name}_`) ||
        !/^pepys_[a-z0-9]+(?:_[a-z0-9]+)+$/u.test(tool.name)
      ) {
        issues.push(`Invalid MCP tool name ${tool.name}`);
      }

      if (names.has(tool.name) || (queries.has(tool.name) && queries.get(tool.name) !== tool)) {
        issues.push(`Duplicate tool ${tool.name}`);
      }

      names.add(tool.name);

      try {
        const input = z.toJSONSchema(tool.input);
        const output = z.toJSONSchema(tool.output);

        if (
          input.type !== 'object' ||
          output.type !== 'object' ||
          !hasDescriptions(input) ||
          !tool.narrow.trim() ||
          !tool.description.trim()
        ) {
          issues.push(`Check object schemas and descriptions for ${tool.name}`);
        }

        if (!tool.page) {
          continue;
        }

        z.toJSONSchema(tool.page.key);
        z.toJSONSchema(tool.page.item);

        if (
          ['cursor', 'limit'].some((name) => Object.hasOwn(input.properties ?? {}, name)) ||
          ['items', 'total', 'nextCursor', 'live'].some((name) =>
            Object.hasOwn(output.properties ?? {}, name),
          )
        ) {
          issues.push(`Reserved page field in ${tool.name}`);
        }
      } catch {
        issues.push(`Cannot publish the schema of ${tool.name}`);
      }
    }
  }

  const visible = new Set<string>(mcp?.kinds);

  for (const name of mcp?.tools ?? []) {
    if (!names.has(name)) {
      issues.push(`Unknown MCP tool ${name}`);
    }
  }

  for (const kind of visible) {
    if (!kinds.has(kind)) {
      issues.push(`Unknown MCP kind ${kind}`);
    }
  }

  for (const [kind, allowed] of Object.entries(mcp?.fields ?? {})) {
    if (
      !visible.has(kind) ||
      !fields.has(kind) ||
      allowed.some((name) => fields.get(kind)?.has(name) !== true)
    ) {
      issues.push(`Invalid MCP fields for ${kind}`);
    }
  }

  return issues.map((message) => ({ kind: 'invalid-mcp', message }));
}

function hasDescriptions(schema: z.core.JSONSchema.BaseSchema): boolean {
  return (
    [
      ...(schema.anyOf ?? []),
      ...(schema.oneOf ?? []),
      ...(schema.allOf ?? []),
      ...(schema.prefixItems ?? []),
      ...(Array.isArray(schema.items) ? schema.items : []),
    ].every((branch) => typeof branch !== 'object' || hasDescriptions(branch)) &&
    Object.values(schema.properties ?? {}).every(
      (property) =>
        typeof property === 'object' &&
        Boolean(property.description?.trim()) &&
        hasDescriptions(property),
    ) &&
    (schema.items === undefined ||
      typeof schema.items !== 'object' ||
      Array.isArray(schema.items) ||
      hasDescriptions(schema.items))
  );
}
