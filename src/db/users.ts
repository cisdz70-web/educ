import { eq } from 'drizzle-orm';
import { getDb } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  fullName: string = ''
) {
  try {
    const db = getDb();
    const cleanName = fullName.trim() || email.split('@')[0] || 'مستخدم';
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName: cleanName,
        role: 'admin',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(fullName.trim() ? { fullName: cleanName } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('تعذر مزامنة بيانات المستخدم مع قاعدة البيانات.', {
      cause: error,
    });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const db = getDb();
    const rows = await db.select().from(users).where(eq(users.uid, uid));
    return rows[0] || null;
  } catch (error) {
    console.error('Database query failed in getUserByUid:', error);
    throw new Error('تعذر جلب بيانات المستخدم.', { cause: error });
  }
}
