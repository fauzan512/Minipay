import { db, subscribersTable, type Subscriber } from "@workspace/db";
import { eq } from "drizzle-orm";

export async function addSubscriber(input: {
  chatId: string;
  firstName?: string;
  username?: string;
}): Promise<{ added: boolean }> {
  const existing = await db
    .select()
    .from(subscribersTable)
    .where(eq(subscribersTable.chatId, input.chatId))
    .limit(1);

  if (existing.length > 0) {
    return { added: false };
  }

  await db.insert(subscribersTable).values({
    chatId: input.chatId,
    firstName: input.firstName ?? null,
    username: input.username ?? null,
  });

  return { added: true };
}

export async function removeSubscriber(chatId: string): Promise<{ removed: boolean }> {
  const result = await db
    .delete(subscribersTable)
    .where(eq(subscribersTable.chatId, chatId))
    .returning({ chatId: subscribersTable.chatId });
  return { removed: result.length > 0 };
}

export async function isSubscribed(chatId: string): Promise<boolean> {
  const rows = await db
    .select({ chatId: subscribersTable.chatId })
    .from(subscribersTable)
    .where(eq(subscribersTable.chatId, chatId))
    .limit(1);
  return rows.length > 0;
}

export async function listSubscribers(): Promise<Subscriber[]> {
  return db.select().from(subscribersTable);
}

export async function countSubscribers(): Promise<number> {
  const rows = await db.select({ chatId: subscribersTable.chatId }).from(subscribersTable);
  return rows.length;
}
