import { pgTable, text, bigint, timestamp } from "drizzle-orm/pg-core";

export const subscribersTable = pgTable("telegram_subscribers", {
  chatId: text("chat_id").primaryKey(),
  firstName: text("first_name"),
  username: text("username"),
  subscribedAt: timestamp("subscribed_at").notNull().defaultNow(),
  lastSeenUpdateId: bigint("last_seen_update_id", { mode: "number" }),
});

export type Subscriber = typeof subscribersTable.$inferSelect;
export type InsertSubscriber = typeof subscribersTable.$inferInsert;
