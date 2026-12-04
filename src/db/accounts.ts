import { and, asc, eq, inArray } from 'drizzle-orm';
import { getDb, getRequestAdminPasscode } from './index.ts';
import {
  accounts,
  attendanceSessions,
  classes,
  teacherClassAssignments,
} from './schema.ts';
import {
  hashPassword,
  safeEqualString,
  verifyPassword,
} from '../lib/auth-crypto.ts';

export interface PublicAccount {
  id: number;
  username: string;
  fullName: string;
  role: string;
  subject: string;
  isActive: boolean;
  createdAt: Date;
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function toPublicAccount(row: typeof accounts.$inferSelect): PublicAccount {
  return {
    id: row.id,
    username: row.username,
    fullName: row.fullName,
    role: row.role,
    subject: row.subject,
    isActive: row.isActive,
    createdAt: row.createdAt,
  };
}

export async function getAuthBootstrapStatus() {
  try {
    const db = getDb();
    const admins = await db
      .select({ id: accounts.id, username: accounts.username })
      .from(accounts)
      .where(eq(accounts.role, 'admin'))
      .limit(1);

    const envPasscode = getRequestAdminPasscode();
    return {
      hasAdmin: admins.length > 0,
      hasEnvPasscode: envPasscode.length > 0,
    };
  } catch (error) {
    console.error('Database query failed in getAuthBootstrapStatus:', error);
    throw new Error('تعذر التحقق من حالة إعداد النظام.', { cause: error });
  }
}

export async function bootstrapAdminAccount(input: {
  username: string;
  fullName: string;
  password: string;
}) {
  try {
    const db = getDb();
    const envPasscode = getRequestAdminPasscode();
    if (envPasscode.length > 0) {
      return { error: 'تم تفعيل رمز الإدارة عبر متغيرات البيئة مسبقاً.' };
    }

    const cleanUsername = normalizeUsername(input.username);
    const cleanName = input.fullName.trim();
    if (cleanUsername.length < 3 || cleanName.length < 2) {
      return { error: 'يرجى إدخال اسم مستخدم واسم كامل صالحين.' };
    }
    if (input.password.length < 6) {
      return { error: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.' };
    }

    const created = await db.transaction(async (tx) => {
      const existingAdmins = await tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.role, 'admin'))
        .limit(1);

      if (existingAdmins.length > 0) {
        return null;
      }

      const [row] = await tx
        .insert(accounts)
        .values({
          username: cleanUsername,
          fullName: cleanName,
          role: 'admin',
          subject: 'الإدارة',
          passwordHash: await hashPassword(input.password),
          isActive: true,
        })
        .returning();

      return row;
    });

    if (!created) {
      return { error: 'حساب الإدارة الرئيسي مُعد مسبقاً.' };
    }

    return { account: toPublicAccount(created) };
  } catch (error: any) {
    console.error('Database query failed in bootstrapAdminAccount:', error);
    throw new Error('تعذر إنشاء حساب الإدارة الرئيسي.', { cause: error });
  }
}

export async function authenticateWithCredentials(
  usernameInput: string,
  passwordInput: string
): Promise<PublicAccount | null> {
  try {
    const db = getDb();
    const cleanUsername = normalizeUsername(usernameInput);
    const envPasscode = getRequestAdminPasscode();

    // Check configured ADMIN_PASSCODE override first for admin login
    if (
      envPasscode.length > 0 &&
      (await safeEqualString(passwordInput, envPasscode))
    ) {
      const admins = await db
        .select()
        .from(accounts)
        .where(eq(accounts.role, 'admin'))
        .limit(1);

      if (admins.length > 0) {
        const adminRow = admins[0];
        if (cleanUsername === adminRow.username || cleanUsername === 'admin') {
          return toPublicAccount(adminRow);
        }
      } else if (cleanUsername === 'admin' || cleanUsername.length >= 3) {
        const [createdAdmin] = await db
          .insert(accounts)
          .values({
            username: cleanUsername || 'admin',
            fullName: 'إدارة المؤسسة',
            role: 'admin',
            subject: 'الإدارة',
            passwordHash: await hashPassword(envPasscode),
            isActive: true,
          })
          .onConflictDoNothing()
          .returning();
        if (createdAdmin) {
          return toPublicAccount(createdAdmin);
        }
      }
    }

    const rows = await db
      .select()
      .from(accounts)
      .where(eq(accounts.username, cleanUsername))
      .limit(1);

    const account = rows[0];
    if (!account || !account.isActive) return null;

    const valid = await verifyPassword(passwordInput, account.passwordHash);
    if (!valid) return null;

    return toPublicAccount(account);
  } catch (error) {
    console.error('Database query failed in authenticateWithCredentials:', error);
    throw new Error('تعذر التحقق من بيانات الدخول.', { cause: error });
  }
}

export async function getActiveAccountById(
  id: number
): Promise<PublicAccount | null> {
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, id), eq(accounts.isActive, true)))
      .limit(1);
    return rows[0] ? toPublicAccount(rows[0]) : null;
  } catch (error) {
    console.error('Database query failed in getActiveAccountById:', error);
    throw new Error('تعذر جلب بيانات الحساب.', { cause: error });
  }
}

async function syncTeacherClassAssignments(
  teacherId: number,
  rawClassIds: unknown[]
): Promise<number[]> {
  const db = getDb();
  const requestedIds = Array.from(
    new Set(
      rawClassIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );

  let validClassIds: number[] = [];
  if (requestedIds.length > 0) {
    const existingClasses = await db
      .select({ id: classes.id })
      .from(classes)
      .where(inArray(classes.id, requestedIds));
    validClassIds = existingClasses.map((c) => c.id);
  }

  await db
    .delete(teacherClassAssignments)
    .where(eq(teacherClassAssignments.teacherAccountId, teacherId));

  if (validClassIds.length > 0) {
    await db
      .insert(teacherClassAssignments)
      .values(
        validClassIds.map((classId) => ({
          teacherAccountId: teacherId,
          classId,
        }))
      )
      .onConflictDoNothing();
  }

  // Keep legacy classes.teacher_account_id consistent when unassigning an old class
  const legacyClasses = await db
    .select({ id: classes.id })
    .from(classes)
    .where(eq(classes.teacherAccountId, teacherId));
  const validSet = new Set(validClassIds);
  const removedLegacyIds = legacyClasses
    .map((c) => c.id)
    .filter((id) => !validSet.has(id));
  if (removedLegacyIds.length > 0) {
    await db
      .update(classes)
      .set({ teacherAccountId: null, teacherName: '' })
      .where(inArray(classes.id, removedLegacyIds));
  }

  return validClassIds;
}

export async function listTeacherAccounts() {
  try {
    const db = getDb();
    const teacherRows = await db
      .select({
        id: accounts.id,
        username: accounts.username,
        fullName: accounts.fullName,
        role: accounts.role,
        subject: accounts.subject,
        isActive: accounts.isActive,
        createdAt: accounts.createdAt,
      })
      .from(accounts)
      .where(eq(accounts.role, 'teacher'))
      .orderBy(asc(accounts.fullName));

    const [classRows, assignmentRows] = await Promise.all([
      db
        .select({
          id: classes.id,
          name: classes.name,
          teacherAccountId: classes.teacherAccountId,
        })
        .from(classes)
        .orderBy(asc(classes.name)),
      db
        .select({
          teacherAccountId: teacherClassAssignments.teacherAccountId,
          classId: teacherClassAssignments.classId,
        })
        .from(teacherClassAssignments),
    ]);

    const classById = new Map(classRows.map((c) => [c.id, c]));
    const teacherToClassIds = new Map<number, Set<number>>();

    for (const row of assignmentRows) {
      if (!classById.has(row.classId)) continue;
      const set = teacherToClassIds.get(row.teacherAccountId) || new Set();
      set.add(row.classId);
      teacherToClassIds.set(row.teacherAccountId, set);
    }

    for (const c of classRows) {
      if (c.teacherAccountId) {
        const set = teacherToClassIds.get(c.teacherAccountId) || new Set();
        set.add(c.id);
        teacherToClassIds.set(c.teacherAccountId, set);
      }
    }

    return teacherRows.map((t) => {
      const assignedIds = Array.from(teacherToClassIds.get(t.id) || []);
      const assignedClasses = assignedIds
        .map((id) => classById.get(id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c));
      return {
        ...t,
        assignedClassIds: assignedClasses.map((c) => c.id),
        assignedClassesCount: assignedClasses.length,
        assignedClassNames: assignedClasses.map((c) => c.name),
      };
    });
  } catch (error) {
    console.error('Database query failed in listTeacherAccounts:', error);
    throw new Error('تعذر جلب قائمة حسابات الأساتذة.', { cause: error });
  }
}

export async function createTeacherAccount(input: {
  username: string;
  fullName: string;
  subject?: string;
  password: string;
  assignedClassIds?: number[];
}) {
  try {
    const db = getDb();
    const cleanUsername = normalizeUsername(input.username);
    const cleanName = input.fullName.trim();
    if (cleanUsername.length < 3 || !/^[a-z0-9_.-]+$/.test(cleanUsername)) {
      return {
        error:
          'اسم المستخدم يجب أن يكون بالإنجليزية (3 أحرف على الأقل، حروف وأرقام فقط).',
      };
    }
    if (cleanName.length < 2) {
      return { error: 'يرجى إدخال الاسم الكامل للأستاذ.' };
    }
    if (input.password.length < 4) {
      return { error: 'كلمة المرور يجب أن تكون 4 أحرف على الأقل.' };
    }

    const existing = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.username, cleanUsername))
      .limit(1);

    if (existing.length > 0) {
      return { error: 'اسم المستخدم مستخدم مسبقاً، اختر اسماً آخر.' };
    }

    const [created] = await db
      .insert(accounts)
      .values({
        username: cleanUsername,
        fullName: cleanName,
        role: 'teacher',
        subject: (input.subject || '').trim(),
        passwordHash: await hashPassword(input.password),
        isActive: true,
      })
      .returning();

    const assignedClassIds = Array.isArray(input.assignedClassIds)
      ? await syncTeacherClassAssignments(created.id, input.assignedClassIds)
      : [];

    return {
      account: {
        ...toPublicAccount(created),
        assignedClassIds,
      },
    };
  } catch (error) {
    console.error('Database query failed in createTeacherAccount:', error);
    throw new Error('تعذر إنشاء حساب الأستاذ.', { cause: error });
  }
}

export async function updateTeacherAccount(
  teacherId: number,
  input: {
    fullName?: string;
    subject?: string;
    password?: string;
    isActive?: boolean;
    assignedClassIds?: number[];
  }
) {
  try {
    const db = getDb();
    const existingRows = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, teacherId), eq(accounts.role, 'teacher')))
      .limit(1);

    if (existingRows.length === 0) {
      return null;
    }

    const updates: Partial<typeof accounts.$inferInsert> = {};
    if (input.fullName !== undefined && input.fullName.trim().length >= 2) {
      updates.fullName = input.fullName.trim();
    }
    if (input.subject !== undefined) {
      updates.subject = input.subject.trim();
    }
    if (input.isActive !== undefined) {
      updates.isActive = Boolean(input.isActive);
    }
    if (input.password && input.password.trim().length >= 4) {
      updates.passwordHash = await hashPassword(input.password.trim());
    }

    let updated = existingRows[0];
    if (Object.keys(updates).length > 0) {
      const [row] = await db
        .update(accounts)
        .set(updates)
        .where(eq(accounts.id, teacherId))
        .returning();
      updated = row;
    }

    if (Array.isArray(input.assignedClassIds)) {
      await syncTeacherClassAssignments(teacherId, input.assignedClassIds);
    }

    // Sync teacherName on legacy assigned classes if fullName changed
    if (updates.fullName) {
      await db
        .update(classes)
        .set({ teacherName: updates.fullName })
        .where(eq(classes.teacherAccountId, teacherId));
    }

    return toPublicAccount(updated);
  } catch (error) {
    console.error('Database query failed in updateTeacherAccount:', error);
    throw new Error('تعذر تحديث بيانات الأستاذ.', { cause: error });
  }
}

export async function deleteTeacherAccount(teacherId: number) {
  try {
    const db = getDb();
    const existingRows = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.id, teacherId), eq(accounts.role, 'teacher')))
      .limit(1);

    if (existingRows.length === 0) {
      return false;
    }

    await db.delete(accounts).where(eq(accounts.id, teacherId));
    return true;
  } catch (error) {
    console.error('Database query failed in deleteTeacherAccount:', error);
    throw new Error('تعذر حذف حساب الأستاذ.', { cause: error });
  }
}

export async function listStaffTeachersForDuty() {
  try {
    const db = getDb();
    return await db
      .select({
        id: accounts.id,
        fullName: accounts.fullName,
        subject: accounts.subject,
      })
      .from(accounts)
      .where(and(eq(accounts.role, 'teacher'), eq(accounts.isActive, true)))
      .orderBy(asc(accounts.fullName));
  } catch (error) {
    console.error('Database query failed in listStaffTeachersForDuty:', error);
    throw new Error('تعذر جلب قائمة الأساتذة.', { cause: error });
  }
}

export async function listSupervisorAccounts() {
  try {
    const db = getDb();
    const supervisorRows = await db
      .select({
        id: accounts.id,
        username: accounts.username,
        fullName: accounts.fullName,
        role: accounts.role,
        subject: accounts.subject,
        isActive: accounts.isActive,
        createdAt: accounts.createdAt,
      })
      .from(accounts)
      .where(eq(accounts.role, 'supervisor'))
      .orderBy(asc(accounts.fullName));

    const dutySessions = await db
      .select({
        id: attendanceSessions.id,
        supervisorAccountId: attendanceSessions.supervisorAccountId,
      })
      .from(attendanceSessions)
      .where(eq(attendanceSessions.isDutyCover, true));

    const countsMap = new Map<number, number>();
    for (const s of dutySessions) {
      if (s.supervisorAccountId) {
        countsMap.set(
          s.supervisorAccountId,
          (countsMap.get(s.supervisorAccountId) || 0) + 1
        );
      }
    }

    return supervisorRows.map((sup) => ({
      ...sup,
      dutySessionsCount: countsMap.get(sup.id) || 0,
    }));
  } catch (error) {
    console.error('Database query failed in listSupervisorAccounts:', error);
    throw new Error('تعذر جلب قائمة حسابات مشرفي التربية.', { cause: error });
  }
}

export async function createSupervisorAccount(input: {
  username: string;
  fullName: string;
  subject?: string;
  password: string;
}) {
  try {
    const db = getDb();
    const cleanUsername = normalizeUsername(input.username);
    const cleanName = input.fullName.trim();
    if (cleanUsername.length < 3 || !/^[a-z0-9_.-]+$/.test(cleanUsername)) {
      return {
        error:
          'اسم المستخدم يجب أن يكون بالإنجليزية (3 أحرف على الأقل، حروف وأرقام فقط).',
      };
    }
    if (cleanName.length < 2) {
      return { error: 'يرجى إدخال الاسم الكامل لمشرف التربية.' };
    }
    if (input.password.length < 4) {
      return { error: 'كلمة المرور يجب أن تكون 4 أحرف على الأقل.' };
    }

    const existing = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.username, cleanUsername))
      .limit(1);

    if (existing.length > 0) {
      return { error: 'اسم المستخدم مستخدم مسبقاً، اختر اسماً آخر.' };
    }

    const [created] = await db
      .insert(accounts)
      .values({
        username: cleanUsername,
        fullName: cleanName,
        role: 'supervisor',
        subject: (input.subject || 'مشرف تربية').trim(),
        passwordHash: await hashPassword(input.password),
        isActive: true,
      })
      .returning();

    return { account: toPublicAccount(created) };
  } catch (error) {
    console.error('Database query failed in createSupervisorAccount:', error);
    throw new Error('تعذر إنشاء حساب مشرف التربية.', { cause: error });
  }
}

export async function updateSupervisorAccount(
  supervisorId: number,
  input: {
    fullName?: string;
    subject?: string;
    password?: string;
    isActive?: boolean;
  }
) {
  try {
    const db = getDb();
    const existingRows = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, supervisorId), eq(accounts.role, 'supervisor')))
      .limit(1);

    if (existingRows.length === 0) {
      return null;
    }

    const updates: Partial<typeof accounts.$inferInsert> = {};
    if (input.fullName !== undefined && input.fullName.trim().length >= 2) {
      updates.fullName = input.fullName.trim();
    }
    if (input.subject !== undefined) {
      updates.subject = input.subject.trim();
    }
    if (input.isActive !== undefined) {
      updates.isActive = Boolean(input.isActive);
    }
    if (input.password && input.password.trim().length >= 4) {
      updates.passwordHash = await hashPassword(input.password.trim());
    }

    const [updated] = await db
      .update(accounts)
      .set(updates)
      .where(eq(accounts.id, supervisorId))
      .returning();

    if (updates.fullName) {
      await db
        .update(attendanceSessions)
        .set({ supervisorName: updates.fullName })
        .where(eq(attendanceSessions.supervisorAccountId, supervisorId));
    }

    return toPublicAccount(updated);
  } catch (error) {
    console.error('Database query failed in updateSupervisorAccount:', error);
    throw new Error('تعذر تحديث بيانات مشرف التربية.', { cause: error });
  }
}

export async function deleteSupervisorAccount(supervisorId: number) {
  try {
    const db = getDb();
    const existingRows = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.id, supervisorId), eq(accounts.role, 'supervisor')))
      .limit(1);

    if (existingRows.length === 0) {
      return false;
    }

    await db.delete(accounts).where(eq(accounts.id, supervisorId));
    return true;
  } catch (error) {
    console.error('Database query failed in deleteSupervisorAccount:', error);
    throw new Error('تعذر حذف حساب مشرف التربية.', { cause: error });
  }
}
