import { definePlugin } from '@pepys/kit';
import { githubSettings } from './github-settings.ts';
import { githubSource } from './github-source.ts';
import { deliveryTool } from './queries/delivery-tool.ts';
import { githubDeliveryConsumers } from './queries/github-delivery-consumers.ts';
import { githubPresentations } from './queries/github-presentations.ts';
import { pullRequestDeliveryQuery } from './queries/pull-request-delivery-query.ts';
import { githubWorkflowStatusConsumer } from './workflow-status/github-workflow-status-consumer.ts';

// One plug-in for every deployment. A deployment that uses another tag pattern sets
// `settings.github.deployTagPattern` in its deployment file.
export const githubPlugin = definePlugin({
  name: 'github',
  settings: githubSettings,
  sources: [githubSource],
  consumers: [...githubDeliveryConsumers, githubWorkflowStatusConsumer],
  presentations: githubPresentations,
  tools: [deliveryTool],
  queries: [pullRequestDeliveryQuery],
});
