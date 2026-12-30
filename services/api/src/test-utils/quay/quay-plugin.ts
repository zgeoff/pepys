import { defineConsumer, definePlugin, definePresentation, defineTable } from '@pepys/kit';

// A stub plug-in of notices pinned at a quay, each with a number, a code like a commit hash and a
// body that the search index reads.

export const quayNoticeConsumer = defineConsumer({
  name: 'quay_notice',
  entry: new URL('quay-notice.consumer.ts', import.meta.url),
  input: { mode: 'fact', streams: [] },
  tables: {
    quay_notice: defineTable({
      columns: {
        id: { kind: 'entityID' },
        number: { kind: 'integer' },
        code: { kind: 'text', nullable: true },
        title: { kind: 'text' },
        body: { kind: 'text', nullable: true },
        updated_at: { kind: 'timestamp' },
      },
      primaryKey: ['id'],
      indexes: [],
    }),
    quay_notice_alias: defineTable({
      columns: {
        alias: { kind: 'text' },
        entity_id: { kind: 'entityID' },
        updated_at: { kind: 'timestamp' },
      },
      primaryKey: ['alias'],
      indexes: [],
    }),
  },
  entityViews: [
    {
      table: 'quay_notice',
      kind: 'quay:notice',
      id: 'id',
      title: 'title',
      url: null,
      actor: null,
      updatedAt: 'updated_at',
    },
  ],
  reads: [],
  links: [],
});

export const quayPlugin = definePlugin({
  name: 'quay',
  consumers: [quayNoticeConsumer],
  presentations: [
    definePresentation({
      consumer: quayNoticeConsumer,
      kind: 'quay:notice',
      search: ['number', 'code'],
      searchField: 'body',
      summary: () => ({}),
      fields: {
        body: {
          description: 'The text of the notice.',
          read: (row) => row.body,
        },
      },
    }),
  ],
});
