import { and, desc, eq } from 'drizzle-orm';
import { sqlDb } from './index.ts';
import { users, workspaceItems } from './schema.ts';

export async function getOrCreateSqlUser(
  uid: string,
  email: string,
  displayName = 'CareerOS User'
) {
  try {
    const result = await sqlDb
      .insert(users)
      .values({
        uid,
        email,
        displayName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to sync user profile right now.', { cause: error });
  }
}

export async function listUserWorkspaceItems(uid: string) {
  try {
    return await sqlDb
      .select({
        id: workspaceItems.id,
        externalId: workspaceItems.externalId,
        kind: workspaceItems.kind,
        title: workspaceItems.title,
        mimeType: workspaceItems.mimeType,
        webUrl: workspaceItems.webUrl,
        notes: workspaceItems.notes,
        createdAt: workspaceItems.createdAt,
        updatedAt: workspaceItems.updatedAt,
      })
      .from(workspaceItems)
      .innerJoin(users, eq(workspaceItems.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(workspaceItems.updatedAt));
  } catch (error) {
    console.error('Database workspace item query failed:', error);
    throw new Error('Unable to load pinned Workspace items right now.', { cause: error });
  }
}

export async function saveUserWorkspaceItem(
  uid: string,
  email: string,
  displayName: string,
  input: {
    externalId: string;
    kind: string;
    title: string;
    mimeType?: string;
    webUrl?: string;
    notes?: string;
  }
) {
  try {
    const userRow = await getOrCreateSqlUser(uid, email, displayName);
    const existing = await sqlDb
      .select()
      .from(workspaceItems)
      .where(
        and(
          eq(workspaceItems.userId, userRow.id),
          eq(workspaceItems.externalId, input.externalId)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      const updated = await sqlDb
        .update(workspaceItems)
        .set({
          title: input.title,
          mimeType: input.mimeType ?? existing[0].mimeType,
          webUrl: input.webUrl ?? existing[0].webUrl,
          notes: input.notes ?? existing[0].notes,
          updatedAt: new Date(),
        })
        .where(eq(workspaceItems.id, existing[0].id))
        .returning();
      return updated[0];
    }

    const inserted = await sqlDb
      .insert(workspaceItems)
      .values({
        userId: userRow.id,
        externalId: input.externalId,
        kind: input.kind,
        title: input.title,
        mimeType: input.mimeType || '',
        webUrl: input.webUrl || '',
        notes: input.notes || '',
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database workspace item save failed:', error);
    throw new Error('Unable to save pinned Workspace item right now.', { cause: error });
  }
}

export async function deleteUserWorkspaceItem(uid: string, itemId: number) {
  try {
    const userRows = await sqlDb.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (userRows.length === 0) return false;

    const deleted = await sqlDb
      .delete(workspaceItems)
      .where(
        and(eq(workspaceItems.id, itemId), eq(workspaceItems.userId, userRows[0].id))
      )
      .returning();

    return deleted.length > 0;
  } catch (error) {
    console.error('Database workspace item delete failed:', error);
    throw new Error('Unable to remove pinned Workspace item right now.', { cause: error });
  }
}
