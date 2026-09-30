import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const guidelinesTable = pgTable('guidelines', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  /** Manual catalogue order (admin DnD). Lower values appear first. */
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
