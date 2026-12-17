import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const project = pgTable(
  "project",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    content: jsonb("content").notNull(),
    // SHA-256 of the author's edit token. Null for CVs published before
    // editing existed; those stay read-only.
    editTokenHash: text("edit_token_hash"),
    createdAt: timestamp("created_at")
    .$defaultFn(() => new Date())
    .notNull(),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [
    index("idx_project_created_at").on(table.createdAt),
    index("idx_project_title").on(table.title),
  ]
)
