import { integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const workspaces = pgTable('vault_workspaces', {
  ownerId: text('owner_id').primaryKey(),
  revision: integer('revision').notNull(),
  data: jsonb('data').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
