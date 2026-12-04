import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { getDb } from './index.ts';
import {
  accounts,
  attendanceSessions,
  classes,
  sessionSubstitutions,
  teacherClassAssignments,
  teacherSchedules,
} from './schema.ts';
import type { PublicAccount } from './accounts.ts';
import {
  getDayOfWeekFromIsoDate,
  resolveDateTimeToSchoolSlot,
  SCHOOL_PERIOD_WINDOWS,
} from '../lib/schedule-utils.ts';

const VALID_PERIODS = new Set(SCHOOL_PERIOD_WINDOWS.map((p) => p.period));
const PERIOD_ORDER = new Map(
  SCHOOL_PERIOD_WINDOWS.map((p, idx) => [p.period, idx])
);

function sortByDayAndPeriod<T extends { dayOfWeek: number; period: string }>(
  rows: T[]
): T[] {
  return [...rows].sort((a, b) => {
    if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
    return (PERIOD_ORDER.get(a.period) ?? 99) - (PERIOD_ORDER.get(b.period) ?? 99);
  });
}

export async function getTeacherWeeklySchedule(teacherId: number) {
  try {
    const db = getDb();
    const rows = await db
      .select({
        id: teacherSchedules.id,
        teacherAccountId: teacherSchedules.teacherAccountId,
        teacherName: accounts.fullName,
        teacherSubject: accounts.subject,
        classId: teacherSchedules.classId,
        className: classes.name,
        gradeLevel: classes.gradeLevel,
        classRoom: classes.room,
        dayOfWeek: teacherSchedules.dayOfWeek,
        period: teacherSchedules.period,
        room: teacherSchedules.room,
        subject: teacherSchedules.subject,
      })
      .from(teacherSchedules)
      .innerJoin(accounts, eq(teacherSchedules.teacherAccountId, accounts.id))
      .innerJoin(classes, eq(teacherSchedules.classId, classes.id))
      .where(eq(teacherSchedules.teacherAccountId, teacherId));

    return sortByDayAndPeriod(rows);
  } catch (error) {
    console.error('Database query failed in getTeacherWeeklySchedule:', error);
    throw new Error('تعذر جلب التوقيت الأسبوعي للأستاذ.', { cause: error });
  }
}

export async function listAllWeeklySchedules() {
  try {
    const db = getDb();
    const rows = await db
      .select({
        id: teacherSchedules.id,
        teacherAccountId: teacherSchedules.teacherAccountId,
        teacherName: accounts.fullName,
        teacherSubject: accounts.subject,
        classId: teacherSchedules.classId,
        className: classes.name,
        gradeLevel: classes.gradeLevel,
        classRoom: classes.room,
        dayOfWeek: teacherSchedules.dayOfWeek,
        period: teacherSchedules.period,
        room: teacherSchedules.room,
        subject: teacherSchedules.subject,
      })
      .from(teacherSchedules)
      .innerJoin(accounts, eq(teacherSchedules.teacherAccountId, accounts.id))
      .innerJoin(classes, eq(teacherSchedules.classId, classes.id));

    return sortByDayAndPeriod(rows);
  } catch (error) {
    console.error('Database query failed in listAllWeeklySchedules:', error);
    throw new Error('تعذر جلب التوقيت الأسبوعي.', { cause: error });
  }
}

export async function upsertTeacherScheduleSlot(input: {
  teacherAccountId: number;
  classId: number;
  dayOfWeek: number;
  period: string;
  room?: string;
  subject?: string;
}) {
  try {
    const db = getDb();
    if (!Number.isInteger(input.dayOfWeek) || input.dayOfWeek < 0 || input.dayOfWeek > 4) {
      throw new Error('اليوم المحدد غير صالح (أيام الدراسة من الأحد إلى الخميس).');
    }
    if (!VALID_PERIODS.has(input.period)) {
      throw new Error('الحصة الزمنية غير صالحة.');
    }

    const [teacherRows, classRows] = await Promise.all([
      db
        .select({
          id: accounts.id,
          fullName: accounts.fullName,
          subject: accounts.subject,
        })
        .from(accounts)
        .where(
          and(
            eq(accounts.id, input.teacherAccountId),
            eq(accounts.role, 'teacher')
          )
        )
        .limit(1),
      db
        .select({
          id: classes.id,
          name: classes.name,
          room: classes.room,
          subject: classes.subject,
        })
        .from(classes)
        .where(eq(classes.id, input.classId))
        .limit(1),
    ]);

    const teacher = teacherRows[0];
    const classItem = classRows[0];
    if (!teacher) throw new Error('حساب الأستاذ غير موجود.');
    if (!classItem) throw new Error('القسم الدراسي غير موجود.');

    // Prevent double-booking the same class by another teacher in the same day + period
    const classConflictRows = await db
      .select({
        id: teacherSchedules.id,
        teacherAccountId: teacherSchedules.teacherAccountId,
        teacherName: accounts.fullName,
      })
      .from(teacherSchedules)
      .innerJoin(accounts, eq(teacherSchedules.teacherAccountId, accounts.id))
      .where(
        and(
          eq(teacherSchedules.classId, input.classId),
          eq(teacherSchedules.dayOfWeek, input.dayOfWeek),
          eq(teacherSchedules.period, input.period)
        )
      )
      .limit(1);

    if (
      classConflictRows[0] &&
      classConflictRows[0].teacherAccountId !== input.teacherAccountId
    ) {
      throw new Error(
        `القسم (${classItem.name}) مبرمج مسبقاً في نفس الحصة مع الأستاذ ${classConflictRows[0].teacherName}.`
      );
    }

    const cleanRoom = (input.room ?? classItem.room ?? '').trim();
    const cleanSubject = (
      input.subject ||
      teacher.subject ||
      classItem.subject ||
      ''
    ).trim();

    const [saved] = await db
      .insert(teacherSchedules)
      .values({
        teacherAccountId: input.teacherAccountId,
        classId: input.classId,
        dayOfWeek: input.dayOfWeek,
        period: input.period,
        room: cleanRoom,
        subject: cleanSubject,
      })
      .onConflictDoUpdate({
        target: [
          teacherSchedules.teacherAccountId,
          teacherSchedules.dayOfWeek,
          teacherSchedules.period,
        ],
        set: {
          classId: input.classId,
          room: cleanRoom,
          subject: cleanSubject,
        },
      })
      .returning();

    // Ensure teacher also has class assignment authorization
    await db
      .insert(teacherClassAssignments)
      .values({
        teacherAccountId: input.teacherAccountId,
        classId: input.classId,
      })
      .onConflictDoNothing();

    return saved;
  } catch (error) {
    console.error('Database query failed in upsertTeacherScheduleSlot:', error);
    if (error instanceof Error) throw error;
    throw new Error('تعذر حفظ الحصة في التوقيت الأسبوعي.', { cause: error });
  }
}

export async function deleteTeacherScheduleSlot(
  teacherId: number,
  slotId: number
) {
  try {
    const db = getDb();
    const rows = await db
      .select({ id: teacherSchedules.id })
      .from(teacherSchedules)
      .where(
        and(
          eq(teacherSchedules.id, slotId),
          eq(teacherSchedules.teacherAccountId, teacherId)
        )
      )
      .limit(1);

    if (rows.length === 0) return false;

    await db
      .delete(teacherSchedules)
      .where(
        and(
          eq(teacherSchedules.id, slotId),
          eq(teacherSchedules.teacherAccountId, teacherId)
        )
      );
    return true;
  } catch (error) {
    console.error('Database query failed in deleteTeacherScheduleSlot:', error);
    throw new Error('تعذر حذف الحصة من التوقيت الأسبوعي.', { cause: error });
  }
}

export async function listSessionSubstitutions(filters?: {
  teacherId?: number;
  date?: string;
  classId?: number;
}) {
  try {
    const db = getDb();
    const conditions = [];
    if (filters?.teacherId && Number.isInteger(filters.teacherId)) {
      conditions.push(
        eq(sessionSubstitutions.substituteTeacherId, filters.teacherId)
      );
    }
    if (filters?.date) {
      conditions.push(eq(sessionSubstitutions.date, filters.date));
    }
    if (filters?.classId && Number.isInteger(filters.classId)) {
      conditions.push(eq(sessionSubstitutions.classId, filters.classId));
    }

    const baseQuery = db
      .select({
        id: sessionSubstitutions.id,
        substituteTeacherId: sessionSubstitutions.substituteTeacherId,
        substituteTeacherName: accounts.fullName,
        classId: sessionSubstitutions.classId,
        className: classes.name,
        gradeLevel: classes.gradeLevel,
        date: sessionSubstitutions.date,
        period: sessionSubstitutions.period,
        room: sessionSubstitutions.room,
        subject: sessionSubstitutions.subject,
        reasonType: sessionSubstitutions.reasonType,
        absentTeacherId: sessionSubstitutions.absentTeacherId,
        absentTeacherName: sessionSubstitutions.absentTeacherName,
        originalDate: sessionSubstitutions.originalDate,
        originalPeriod: sessionSubstitutions.originalPeriod,
        notes: sessionSubstitutions.notes,
        createdAt: sessionSubstitutions.createdAt,
      })
      .from(sessionSubstitutions)
      .innerJoin(
        accounts,
        eq(sessionSubstitutions.substituteTeacherId, accounts.id)
      )
      .innerJoin(classes, eq(sessionSubstitutions.classId, classes.id));

    const rows =
      conditions.length > 0
        ? await baseQuery
            .where(and(...conditions))
            .orderBy(desc(sessionSubstitutions.date), desc(sessionSubstitutions.createdAt))
        : await baseQuery
            .orderBy(desc(sessionSubstitutions.date), desc(sessionSubstitutions.createdAt))
            .limit(150);

    return rows;
  } catch (error) {
    console.error('Database query failed in listSessionSubstitutions:', error);
    throw new Error('تعذر جلب سجل تعويض الحصص.', { cause: error });
  }
}

export async function getClassFreeSlotsForDate(
  date: string,
  filterClassId?: number
) {
  try {
    const db = getDb();
    const dayOfWeek = getDayOfWeekFromIsoDate(date);
    const isWeekend = dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek < 0;

    const allClasses = filterClassId
      ? await db.select().from(classes).where(eq(classes.id, filterClassId))
      : await db.select().from(classes).orderBy(asc(classes.name));

    if (allClasses.length === 0 || isWeekend) {
      return {
        date,
        dayOfWeek,
        isWeekend,
        classes: allClasses.map((c) => ({
          classId: c.id,
          className: c.name,
          gradeLevel: c.gradeLevel,
          defaultRoom: c.room,
          freePeriods: [] as string[],
          occupiedSlots: [] as Array<{
            period: string;
            teacherId: number;
            teacherName: string;
            subject: string;
            room: string;
            isSubstitution: boolean;
          }>,
        })),
      };
    }

    const classIds = allClasses.map((c) => c.id);

    const [regularRows, subRows] = await Promise.all([
      db
        .select({
          classId: teacherSchedules.classId,
          period: teacherSchedules.period,
          teacherId: teacherSchedules.teacherAccountId,
          teacherName: accounts.fullName,
          subject: teacherSchedules.subject,
          room: teacherSchedules.room,
        })
        .from(teacherSchedules)
        .innerJoin(accounts, eq(teacherSchedules.teacherAccountId, accounts.id))
        .where(
          and(
            inArray(teacherSchedules.classId, classIds),
            eq(teacherSchedules.dayOfWeek, dayOfWeek)
          )
        ),
      db
        .select({
          classId: sessionSubstitutions.classId,
          period: sessionSubstitutions.period,
          teacherId: sessionSubstitutions.substituteTeacherId,
          teacherName: accounts.fullName,
          subject: sessionSubstitutions.subject,
          room: sessionSubstitutions.room,
        })
        .from(sessionSubstitutions)
        .innerJoin(
          accounts,
          eq(sessionSubstitutions.substituteTeacherId, accounts.id)
        )
        .where(
          and(
            inArray(sessionSubstitutions.classId, classIds),
            eq(sessionSubstitutions.date, date)
          )
        ),
    ]);

    const resultClasses = allClasses.map((cls) => {
      const slotMap = new Map<
        string,
        {
          period: string;
          teacherId: number;
          teacherName: string;
          subject: string;
          room: string;
          isSubstitution: boolean;
        }
      >();

      for (const r of regularRows) {
        if (r.classId === cls.id) {
          slotMap.set(r.period, {
            period: r.period,
            teacherId: r.teacherId,
            teacherName: r.teacherName,
            subject: r.subject,
            room: r.room || cls.room,
            isSubstitution: false,
          });
        }
      }

      for (const s of subRows) {
        if (s.classId === cls.id) {
          slotMap.set(s.period, {
            period: s.period,
            teacherId: s.teacherId,
            teacherName: s.teacherName,
            subject: s.subject,
            room: s.room || cls.room,
            isSubstitution: true,
          });
        }
      }

      const freePeriods = SCHOOL_PERIOD_WINDOWS.map((w) => w.period).filter(
        (p) => !slotMap.has(p)
      );
      const occupiedSlots = SCHOOL_PERIOD_WINDOWS.map((w) => slotMap.get(w.period)).filter(
        (item): item is NonNullable<typeof item> => Boolean(item)
      );

      return {
        classId: cls.id,
        className: cls.name,
        gradeLevel: cls.gradeLevel,
        defaultRoom: cls.room,
        freePeriods,
        occupiedSlots,
      };
    });

    return {
      date,
      dayOfWeek,
      isWeekend: false,
      classes: resultClasses,
    };
  } catch (error) {
    console.error('Database query failed in getClassFreeSlotsForDate:', error);
    throw new Error('تعذر جلب حصص الفراغ للأقسام.', { cause: error });
  }
}

export async function createSessionSubstitution(
  input: {
    substituteTeacherId: number;
    classId: number;
    date: string;
    period: string;
    room?: string;
    subject?: string;
    reasonType: 'absent_teacher' | 'free_slot';
    absentTeacherId?: number | null;
    absentTeacherName?: string;
    originalDate?: string;
    originalPeriod?: string;
    notes?: string;
  },
  actorAccount: PublicAccount
) {
  try {
    const db = getDb();
    const dayOfWeek = getDayOfWeekFromIsoDate(input.date);
    if (dayOfWeek < 0 || dayOfWeek === 5 || dayOfWeek === 6) {
      throw new Error('لا يمكن تسجيل تعويض حصة يوم الجمعة أو السبت (عطلة أسبوعية).');
    }
    if (!VALID_PERIODS.has(input.period)) {
      throw new Error('الحصة الزمنية المحددة غير صالحة.');
    }

    const [teacherRows, classRows] = await Promise.all([
      db
        .select({
          id: accounts.id,
          fullName: accounts.fullName,
          subject: accounts.subject,
        })
        .from(accounts)
        .where(
          and(
            eq(accounts.id, input.substituteTeacherId),
            eq(accounts.role, 'teacher'),
            eq(accounts.isActive, true)
          )
        )
        .limit(1),
      db
        .select()
        .from(classes)
        .where(eq(classes.id, input.classId))
        .limit(1),
    ]);

    const subTeacher = teacherRows[0];
    const classItem = classRows[0];
    if (!subTeacher) throw new Error('حساب الأستاذ المعوِّض غير موجود أو غير مفعّل.');
    if (!classItem) throw new Error('القسم الدراسي غير موجود.');

    // Check existing substitution for the same class at (date, period)
    const existingClassSub = await db
      .select({ id: sessionSubstitutions.id })
      .from(sessionSubstitutions)
      .where(
        and(
          eq(sessionSubstitutions.classId, input.classId),
          eq(sessionSubstitutions.date, input.date),
          eq(sessionSubstitutions.period, input.period)
        )
      )
      .limit(1);
    if (existingClassSub.length > 0) {
      throw new Error('يوجد تعويض مسجل مسبقاً لهذا القسم في نفس التاريخ والحصة.');
    }

    // Check existing substitution for the same teacher at (date, period)
    const existingTeacherSub = await db
      .select({ id: sessionSubstitutions.id })
      .from(sessionSubstitutions)
      .where(
        and(
          eq(sessionSubstitutions.substituteTeacherId, input.substituteTeacherId),
          eq(sessionSubstitutions.date, input.date),
          eq(sessionSubstitutions.period, input.period)
        )
      )
      .limit(1);
    if (existingTeacherSub.length > 0) {
      throw new Error('الأستاذ المعوِّض لديه تعويض آخر مسجل في نفس التاريخ والحصة.');
    }

    // Inspect regular schedule for this class at (dayOfWeek, period)
    const regularClassSlotRows = await db
      .select({
        teacherAccountId: teacherSchedules.teacherAccountId,
        teacherName: accounts.fullName,
        room: teacherSchedules.room,
      })
      .from(teacherSchedules)
      .innerJoin(accounts, eq(teacherSchedules.teacherAccountId, accounts.id))
      .where(
        and(
          eq(teacherSchedules.classId, input.classId),
          eq(teacherSchedules.dayOfWeek, dayOfWeek),
          eq(teacherSchedules.period, input.period)
        )
      )
      .limit(1);
    const regularClassSlot = regularClassSlotRows[0] || null;

    if (input.reasonType === 'free_slot' && regularClassSlot) {
      throw new Error(
        `هذه الحصة ليست حصة فراغ للقسم؛ فهي مبرمجة للأستاذ ${regularClassSlot.teacherName}. اختر «تعويض غياب أستاذ آخر» أو اختر حصة فراغ.`
      );
    }

    let resolvedAbsentTeacherId: number | null =
      input.absentTeacherId && Number.isInteger(input.absentTeacherId)
        ? input.absentTeacherId
        : null;
    let resolvedAbsentTeacherName = (input.absentTeacherName || '').trim();

    if (input.reasonType === 'absent_teacher') {
      if (!resolvedAbsentTeacherId && regularClassSlot) {
        resolvedAbsentTeacherId = regularClassSlot.teacherAccountId;
      }
      if (!resolvedAbsentTeacherName && resolvedAbsentTeacherId) {
        const absRows = await db
          .select({ fullName: accounts.fullName })
          .from(accounts)
          .where(eq(accounts.id, resolvedAbsentTeacherId))
          .limit(1);
        resolvedAbsentTeacherName = absRows[0]?.fullName || '';
      }
      if (!resolvedAbsentTeacherName && regularClassSlot) {
        resolvedAbsentTeacherName = regularClassSlot.teacherName;
      }
      if (resolvedAbsentTeacherName.length < 2) {
        throw new Error('يرجى تحديد أو كتابة اسم الأستاذ الغائب المراد تعويض حصته.');
      }
    } else {
      resolvedAbsentTeacherId = null;
      resolvedAbsentTeacherName = '';
    }

    const resolvedRoom = (
      input.room ||
      regularClassSlot?.room ||
      classItem.room ||
      ''
    ).trim();
    const resolvedSubject = (
      input.subject ||
      subTeacher.subject ||
      classItem.subject ||
      ''
    ).trim();

    const [created] = await db
      .insert(sessionSubstitutions)
      .values({
        substituteTeacherId: input.substituteTeacherId,
        classId: input.classId,
        date: input.date,
        period: input.period,
        room: resolvedRoom,
        subject: resolvedSubject,
        reasonType: input.reasonType,
        absentTeacherId: resolvedAbsentTeacherId,
        absentTeacherName: resolvedAbsentTeacherName,
        originalDate: (input.originalDate || '').trim(),
        originalPeriod: (input.originalPeriod || '').trim(),
        notes: (input.notes || '').trim(),
        createdByAccountId: actorAccount.id,
      })
      .returning();

    return {
      ...created,
      substituteTeacherName: subTeacher.fullName,
      className: classItem.name,
      gradeLevel: classItem.gradeLevel,
    };
  } catch (error) {
    console.error('Database query failed in createSessionSubstitution:', error);
    if (error instanceof Error) throw error;
    throw new Error('تعذر تسجيل تعويض الحصة.', { cause: error });
  }
}

export async function deleteSessionSubstitution(
  substitutionId: number,
  actor: PublicAccount
) {
  try {
    const db = getDb();
    const rows = await db
      .select({
        id: sessionSubstitutions.id,
        substituteTeacherId: sessionSubstitutions.substituteTeacherId,
      })
      .from(sessionSubstitutions)
      .where(eq(sessionSubstitutions.id, substitutionId))
      .limit(1);

    const existing = rows[0];
    if (!existing) return 'not_found' as const;

    if (
      actor.role !== 'admin' &&
      existing.substituteTeacherId !== actor.id
    ) {
      return 'forbidden' as const;
    }

    await db
      .delete(sessionSubstitutions)
      .where(eq(sessionSubstitutions.id, substitutionId));
    return 'deleted' as const;
  } catch (error) {
    console.error('Database query failed in deleteSessionSubstitution:', error);
    throw new Error('تعذر إلغاء تعويض الحصة.', { cause: error });
  }
}

export async function resolveTeacherActiveSlot(
  teacherId: number,
  dateInput?: string,
  timeInput?: string
) {
  try {
    const db = getDb();
    const timeResolution = resolveDateTimeToSchoolSlot(dateInput, timeInput);
    const { date, dayOfWeek, isWeekend, matchedPeriod } = timeResolution;

    if (isWeekend || dayOfWeek < 0) {
      return {
        ...timeResolution,
        activeSlot: null,
        todaySlots: [],
      };
    }

    const [regularRows, substitutionRows, submittedSessions] = await Promise.all([
      db
        .select({
          id: teacherSchedules.id,
          classId: teacherSchedules.classId,
          className: classes.name,
          gradeLevel: classes.gradeLevel,
          classRoom: classes.room,
          period: teacherSchedules.period,
          room: teacherSchedules.room,
          subject: teacherSchedules.subject,
        })
        .from(teacherSchedules)
        .innerJoin(classes, eq(teacherSchedules.classId, classes.id))
        .where(
          and(
            eq(teacherSchedules.teacherAccountId, teacherId),
            eq(teacherSchedules.dayOfWeek, dayOfWeek)
          )
        ),
      db
        .select({
          id: sessionSubstitutions.id,
          classId: sessionSubstitutions.classId,
          className: classes.name,
          gradeLevel: classes.gradeLevel,
          classRoom: classes.room,
          period: sessionSubstitutions.period,
          room: sessionSubstitutions.room,
          subject: sessionSubstitutions.subject,
          reasonType: sessionSubstitutions.reasonType,
          absentTeacherName: sessionSubstitutions.absentTeacherName,
          originalDate: sessionSubstitutions.originalDate,
          originalPeriod: sessionSubstitutions.originalPeriod,
          notes: sessionSubstitutions.notes,
        })
        .from(sessionSubstitutions)
        .innerJoin(classes, eq(sessionSubstitutions.classId, classes.id))
        .where(
          and(
            eq(sessionSubstitutions.substituteTeacherId, teacherId),
            eq(sessionSubstitutions.date, date)
          )
        ),
      db
        .select({
          classId: attendanceSessions.classId,
          period: attendanceSessions.period,
          submittedAt: attendanceSessions.submittedAt,
        })
        .from(attendanceSessions)
        .where(eq(attendanceSessions.date, date)),
    ]);

    const submittedMap = new Map<string, Date>();
    for (const s of submittedSessions) {
      submittedMap.set(`${s.classId}:${s.period}`, s.submittedAt);
    }

    const periodSlotMap = new Map<
      string,
      {
        source: 'regular' | 'substitution';
        date: string;
        dayOfWeek: number;
        period: string;
        classId: number;
        className: string;
        gradeLevel: string;
        room: string;
        subject: string;
        isSubstitution: boolean;
        substitutionId: number | null;
        reasonType: 'absent_teacher' | 'free_slot' | null;
        absentTeacherName: string;
        originalDate: string;
        originalPeriod: string;
        notes: string;
        sessionSubmitted: boolean;
        submittedAt: string | null;
      }
    >();

    for (const r of regularRows) {
      const submittedAt = submittedMap.get(`${r.classId}:${r.period}`);
      periodSlotMap.set(r.period, {
        source: 'regular',
        date,
        dayOfWeek,
        period: r.period,
        classId: r.classId,
        className: r.className,
        gradeLevel: r.gradeLevel,
        room: r.room || r.classRoom,
        subject: r.subject,
        isSubstitution: false,
        substitutionId: null,
        reasonType: null,
        absentTeacherName: '',
        originalDate: '',
        originalPeriod: '',
        notes: '',
        sessionSubmitted: Boolean(submittedAt),
        submittedAt: submittedAt ? submittedAt.toISOString() : null,
      });
    }

    // Substitutions override the teacher's slot for that specific date + period
    for (const s of substitutionRows) {
      const submittedAt = submittedMap.get(`${s.classId}:${s.period}`);
      periodSlotMap.set(s.period, {
        source: 'substitution',
        date,
        dayOfWeek,
        period: s.period,
        classId: s.classId,
        className: s.className,
        gradeLevel: s.gradeLevel,
        room: s.room || s.classRoom,
        subject: s.subject,
        isSubstitution: true,
        substitutionId: s.id,
        reasonType:
          s.reasonType === 'absent_teacher' ? 'absent_teacher' : 'free_slot',
        absentTeacherName: s.absentTeacherName,
        originalDate: s.originalDate,
        originalPeriod: s.originalPeriod,
        notes: s.notes,
        sessionSubmitted: Boolean(submittedAt),
        submittedAt: submittedAt ? submittedAt.toISOString() : null,
      });
    }

    const todaySlots = SCHOOL_PERIOD_WINDOWS.map((w) =>
      periodSlotMap.get(w.period)
    ).filter((item): item is NonNullable<typeof item> => Boolean(item));

    const activeSlot = matchedPeriod
      ? periodSlotMap.get(matchedPeriod) || null
      : null;

    return {
      ...timeResolution,
      activeSlot,
      todaySlots,
    };
  } catch (error) {
    console.error('Database query failed in resolveTeacherActiveSlot:', error);
    throw new Error('تعذر مطابقة الحصة الحالية مع التوقيت الأسبوعي.', {
      cause: error,
    });
  }
}
