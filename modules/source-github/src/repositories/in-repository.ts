import { defineLinkType } from '@pepys/kit';

// One constant, which the issue and the pull request declarations both list: the deployment check
// refuses one name with two shapes, and the order of `from` is part of the shape.
export const inRepository = defineLinkType({
  name: 'in_repository',
  from: ['github:issue', 'github:pull_request'],
  to: ['github:repo'],
  hub: true,
  forward: 'in repository',
  reverse: 'contains',
});
