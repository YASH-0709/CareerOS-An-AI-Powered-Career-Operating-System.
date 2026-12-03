import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

// Core users table linked by Firebase Auth UID
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('CareerOS User'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Pinned & organized Google Workspace items (Drive, Docs, Slides, Sheets, Tasks)
export const workspaceItems = pgTable('workspace_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  externalId: text('external_id').notNull(),
  kind: text('kind').notNull(), // 'drive' | 'doc' | 'slide' | 'sheet' | 'task'
  title: text('title').notNull(),
  mimeType: text('mime_type').notNull().default(''),
  webUrl: text('web_url').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  workspaceItems: many(workspaceItems),
}));

export const workspaceItemsRelations = relations(workspaceItems, ({ one }) => ({
  owner: one(users, {
    fields: [workspaceItems.userId],
    references: [users.id],
  }),
}));
