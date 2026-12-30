import { defineTable } from '@pepys/kit';

// Each form a person writes for an entity, with the update time of the newest fact that names it.
export const aliasTable = defineTable({
  columns: {
    alias: { kind: 'text' },
    entity_id: { kind: 'entityID' },
    updated_at: { kind: 'timestamp' },
  },
  primaryKey: ['alias'],
  indexes: [{ columns: ['entity_id'] }],
});
