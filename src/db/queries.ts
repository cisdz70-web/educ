import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { getDb } from './index.ts';
import {
  accounts,
  attendanceRecords,
  attendanceSessions,
  classes,
  schoolSettings,
  sessionSubstitutions,
  studentAbsenceNotices,
  students,
  teacherClassAssignments,
  teacherSchedules,
} from './schema.ts';
import type { PublicAccount } from './accounts.ts';
import { getDayOfWeekFromIsoDate } from '../lib/schedule-utils.ts';

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type IssuedAbsenceNoticeStage =
  | 'notice_1'
  | 'notice_2'
  | 'formal_warning'
  | 'strike_off';
export type AbsenceEscalationStage =
  | 'normal'
  | 'monitoring'
  | IssuedAbsenceNoticeStage;

const VALID_STATUSES: ReadonlySet<string> = new Set([
  'present',
  'absent',
  'late',
  'excused',
]);

const VALID_NOTICE_STAGES: ReadonlySet<string> = new Set([
  'notice_1',
  'notice_2',
  'formal_warning',
  'strike_off',
]);

export function resolveAbsenceEscalation(absentDaysCount: number): {
  stage: AbsenceEscalationStage;
  nextStage: IssuedAbsenceNoticeStage | null;
  daysToNextStage: number | null;
} {
  if (absentDaysCount >= 32) {
    return { stage: 'strike_off', nextStage: null, daysToNextStage: 0 };
  }
  if (absentDaysCount >= 25) {
    return {
      stage: 'formal_warning',
      nextStage: 'strike_off',
      daysToNextStage: 32 - absentDaysCount,
    };
  }
  if (absentDaysCount >= 10) {
    return {
      stage: 'notice_2',
      nextStage: 'formal_warning',
      daysToNextStage: 25 - absentDaysCount,
    };
  }
  if (absentDaysCount >= 3) {
    return {
      stage: 'notice_1',
      nextStage: 'notice_2',
      daysToNextStage: 10 - absentDaysCount,
    };
  }
  if (absentDaysCount >= 1) {
    return {
      stage: 'monitoring',
      nextStage: 'notice_1',
      daysToNextStage: 3 - absentDaysCount,
    };
  }
  return { stage: 'normal', nextStage: 'notice_1', daysToNextStage: 3 };
}

export async function getAuthorizedClasses(account: PublicAccount) {
  try {
    const db = getDb();
    const canViewAllClasses =
      account.role === 'admin' || account.role === 'supervisor';

    let classRows: Array<typeof classes.$inferSelect> = [];
    if (canViewAllClasses) {
      classRows = await db.select().from(classes).orderBy(desc(classes.createdAt));
    } else {
      const [assignmentRows, scheduleRows, substitutionRows] =
        await Promise.all([
          db
            .select({ classId: teacherClassAssignments.classId })
            .from(teacherClassAssignments)
            .where(eq(teacherClassAssignments.teacherAccountId, account.id)),
          db
            .select({ classId: teacherSchedules.classId })
            .from(teacherSchedules)
            .where(eq(teacherSchedules.teacherAccountId, account.id)),
          db
            .select({ classId: sessionSubstitutions.classId })
            .from(sessionSubstitutions)
            .where(eq(sessionSubstitutions.substituteTeacherId, account.id)),
        ]);

      const assignedIds = Array.from(
        new Set([
          ...assignmentRows.map((a) => a.classId),
          ...scheduleRows.map((s) => s.classId),
          ...substitutionRows.map((sub) => sub.classId),
        ])
      );

      classRows =
        assignedIds.length > 0
          ? await db
              .select()
              .from(classes)
              .where(
                or(
                  eq(classes.teacherAccountId, account.id),
                  inArray(classes.id, assignedIds)
                )
              )
              .orderBy(desc(classes.createdAt))
          : await db
              .select()
              .from(classes)
              .where(eq(classes.teacherAccountId, account.id))
              .orderBy(desc(classes.createdAt));
    }

    if (classRows.length === 0) {
      return [];
    }

    const classIds = classRows.map((c) => c.id);
    const studentRows = await db
      .select({
        id: students.id,
        classId: students.classId,
      })
      .from(students)
      .where(inArray(students.classId, classIds));

    const today = new Date().toISOString().slice(0, 10);
    const todaySessions = await db
      .select({
        id: attendanceSessions.id,
        classId: attendanceSessions.classId,
        period: attendanceSessions.period,
        submittedAt: attendanceSessions.submittedAt,
      })
      .from(attendanceSessions)
      .where(
        and(
          inArray(attendanceSessions.classId, classIds),
          eq(attendanceSessions.date, today)
        )
      );

    const studentCountMap = new Map<number, number>();
    for (const s of studentRows) {
      studentCountMap.set(s.classId, (studentCountMap.get(s.classId) || 0) + 1);
    }

    const sessionCountMap = new Map<number, number>();
    for (const sess of todaySessions) {
      sessionCountMap.set(
        sess.classId,
        (sessionCountMap.get(sess.classId) || 0) + 1
      );
    }

    return classRows.map((c) => ({
      ...c,
      studentCount: studentCountMap.get(c.id) || 0,
      todaySessionsCount: sessionCountMap.get(c.id) || 0,
      isOwner: account.role === 'admin',
    }));
  } catch (error) {
    console.error('Database query failed in getAuthorizedClasses:', error);
    throw new Error('تعذر جلب قائمة الأقسام الدراسية.', { cause: error });
  }
}

export async function verifyClassAccess(
  classId: number,
  account: PublicAccount
) {
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(classes)
      .where(eq(classes.id, classId));
    const classItem = rows[0];
    if (!classItem) return null;

    if (account.role === 'admin' || account.role === 'supervisor') {
      return classItem;
    }

    if (classItem.teacherAccountId === account.id) {
      return classItem;
    }

    const [assignmentRows, scheduleRows, substitutionRows] = await Promise.all([
      db
        .select({ id: teacherClassAssignments.id })
        .from(teacherClassAssignments)
        .where(
          and(
            eq(teacherClassAssignments.teacherAccountId, account.id),
            eq(teacherClassAssignments.classId, classId)
          )
        )
        .limit(1),
      db
        .select({ id: teacherSchedules.id })
        .from(teacherSchedules)
        .where(
          and(
            eq(teacherSchedules.teacherAccountId, account.id),
            eq(teacherSchedules.classId, classId)
          )
        )
        .limit(1),
      db
        .select({ id: sessionSubstitutions.id })
        .from(sessionSubstitutions)
        .where(
          and(
            eq(sessionSubstitutions.substituteTeacherId, account.id),
            eq(sessionSubstitutions.classId, classId)
          )
        )
        .limit(1),
    ]);

    if (
      assignmentRows.length > 0 ||
      scheduleRows.length > 0 ||
      substitutionRows.length > 0
    ) {
      return classItem;
    }

    return null;
  } catch (error) {
    console.error('Database query failed in verifyClassAccess:', error);
    throw new Error('تعذر التحقق من صلاحية الوصول إلى القسم.', { cause: error });
  }
}

export async function createClassRecord(input: {
  name: string;
  gradeLevel: string;
  subject?: string;
  room?: string;
  teacherAccountId?: number | null;
  teacherName?: string;
}) {
  try {
    const db = getDb();
    let resolvedTeacherId: number | null = null;
    let resolvedTeacherName = (input.teacherName || '').trim();

    if (input.teacherAccountId && Number.isInteger(input.teacherAccountId)) {
      const tRows = await db
        .select({ id: accounts.id, fullName: accounts.fullName })
        .from(accounts)
        .where(eq(accounts.id, input.teacherAccountId))
        .limit(1);
      if (tRows[0]) {
        resolvedTeacherId = tRows[0].id;
        resolvedTeacherName = tRows[0].fullName;
      }
    }

    const [created] = await db
      .insert(classes)
      .values({
        name: input.name.trim(),
        gradeLevel: input.gradeLevel.trim(),
        subject: (input.subject || '').trim(),
        room: (input.room || '').trim(),
        teacherAccountId: resolvedTeacherId,
        teacherName: resolvedTeacherName,
        teacherEmail: '',
        createdByUid: 'school',
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database query failed in createClassRecord:', error);
    throw new Error('تعذر إنشاء القسم الدراسي.', { cause: error });
  }
}

export async function updateClassRecord(
  classId: number,
  input: {
    name?: string;
    gradeLevel?: string;
    subject?: string;
    room?: string;
    teacherAccountId?: number | null;
    teacherName?: string;
  }
) {
  try {
    const db = getDb();
    const existingRows = await db
      .select()
      .from(classes)
      .where(eq(classes.id, classId))
      .limit(1);
    if (existingRows.length === 0) return null;

    const updates: Partial<typeof classes.$inferInsert> = {};
    if (input.name !== undefined) updates.name = input.name.trim();
    if (input.gradeLevel !== undefined)
      updates.gradeLevel = input.gradeLevel.trim();
    if (input.subject !== undefined) updates.subject = input.subject.trim();
    if (input.room !== undefined) updates.room = input.room.trim();

    if (input.teacherAccountId !== undefined) {
      if (input.teacherAccountId === null) {
        updates.teacherAccountId = null;
        if (input.teacherName !== undefined) {
          updates.teacherName = input.teacherName.trim();
        } else {
          updates.teacherName = '';
        }
      } else if (Number.isInteger(input.teacherAccountId)) {
        const tRows = await db
          .select({ id: accounts.id, fullName: accounts.fullName })
          .from(accounts)
          .where(eq(accounts.id, input.teacherAccountId))
          .limit(1);
        if (tRows[0]) {
          updates.teacherAccountId = tRows[0].id;
          updates.teacherName = tRows[0].fullName;
        }
      }
    } else if (input.teacherName !== undefined) {
      updates.teacherName = input.teacherName.trim();
    }

    const [updated] = await db
      .update(classes)
      .set(updates)
      .where(eq(classes.id, classId))
      .returning();

    return updated;
  } catch (error) {
    console.error('Database query failed in updateClassRecord:', error);
    throw new Error('تعذر تحديث بيانات القسم الدراسي.', { cause: error });
  }
}

export async function deleteClassRecord(classId: number) {
  try {
    const db = getDb();
    const rows = await db
      .select({ id: classes.id })
      .from(classes)
      .where(eq(classes.id, classId));

    if (rows.length === 0) {
      return false;
    }

    await db.delete(classes).where(eq(classes.id, classId));
    return true;
  } catch (error) {
    console.error('Database query failed in deleteClassRecord:', error);
    throw new Error('تعذر حذف القسم الدراسي.', { cause: error });
  }
}

export async function getClassStudentsWithStats(
  classId: number,
  account: PublicAccount
) {
  try {
    const db = getDb();
    const classItem = await verifyClassAccess(classId, account);
    if (!classItem) return null;

    const studentRows = await db
      .select()
      .from(students)
      .where(eq(students.classId, classId))
      .orderBy(students.fullName);

    const recordRows = await db
      .select({
        studentId: attendanceRecords.studentId,
        status: attendanceRecords.status,
        date: attendanceRecords.date,
        justification: attendanceRecords.justification,
      })
      .from(attendanceRecords)
      .where(eq(attendanceRecords.classId, classId));

    const statsMap = new Map<
      number,
      {
        present: number;
        absent: number;
        late: number;
        excused: number;
        unexplainedDates: Set<string>;
      }
    >();
    for (const r of recordRows) {
      const current = statsMap.get(r.studentId) || {
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
        unexplainedDates: new Set<string>(),
      };
      if (r.status === 'present') current.present += 1;
      else if (r.status === 'absent') {
        current.absent += 1;
        const cleanJust = (r.justification || '').trim();
        if (cleanJust === '' || cleanJust === 'غير مبرر') {
          current.unexplainedDates.add(r.date);
        }
      } else if (r.status === 'late') current.late += 1;
      else if (r.status === 'excused') current.excused += 1;
      statsMap.set(r.studentId, current);
    }

    return {
      classItem,
      students: studentRows.map((s) => {
        const st = statsMap.get(s.id);
        const absentDaysCount = st ? st.unexplainedDates.size : 0;
        const escalation = resolveAbsenceEscalation(absentDaysCount);
        return {
          ...s,
          stats: {
            present: st?.present ?? 0,
            absent: st?.absent ?? 0,
            late: st?.late ?? 0,
            excused: st?.excused ?? 0,
            absentDaysCount,
          },
          escalationStage: escalation.stage,
        };
      }),
    };
  } catch (error) {
    console.error('Database query failed in getClassStudentsWithStats:', error);
    throw new Error('تعذر جلب قائمة التلاميذ.', { cause: error });
  }
}

export async function addStudentsToClass(
  classId: number,
  items: Array<{
    fullName: string;
    studentCode?: string;
    guardianName?: string;
    guardianPhone?: string;
  }>
) {
  try {
    const db = getDb();
    const classRows = await db
      .select({ id: classes.id })
      .from(classes)
      .where(eq(classes.id, classId))
      .limit(1);
    if (classRows.length === 0) return null;

    const existingStudents = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.classId, classId));

    let nextNum = existingStudents.length + 1;
    const toInsert = items
      .filter((item) => item.fullName && item.fullName.trim().length > 0)
      .map((item) => {
        const code =
          item.studentCode && item.studentCode.trim().length > 0
            ? item.studentCode.trim()
            : `ST-${classId}-${String(nextNum++).padStart(3, '0')}`;
        return {
          classId,
          fullName: item.fullName.trim(),
          studentCode: code,
          guardianName: (item.guardianName || '').trim(),
          guardianPhone: (item.guardianPhone || '').trim(),
        };
      });

    if (toInsert.length === 0) {
      return [];
    }

    return await db.insert(students).values(toInsert).returning();
  } catch (error) {
    console.error('Database query failed in addStudentsToClass:', error);
    throw new Error('تعذر إضافة التلاميذ إلى القسم.', { cause: error });
  }
}

export async function deleteStudentRecord(studentId: number) {
  try {
    const db = getDb();
    const rows = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.id, studentId));
    if (rows.length === 0) return false;

    await db.delete(students).where(eq(students.id, studentId));
    return true;
  } catch (error) {
    console.error('Database query failed in deleteStudentRecord:', error);
    throw new Error('تعذر حذف سجل التلميذ.', { cause: error });
  }
}

export async function getAttendanceSessionRoster(
  classId: number,
  date: string,
  period: string,
  account: PublicAccount
) {
  try {
    const db = getDb();
    const classItem = await verifyClassAccess(classId, account);
    if (!classItem) return null;

    const studentRows = await db
      .select()
      .from(students)
      .where(eq(students.classId, classId))
      .orderBy(students.fullName);

    const sessionRows = await db
      .select()
      .from(attendanceSessions)
      .where(
        and(
          eq(attendanceSessions.classId, classId),
          eq(attendanceSessions.date, date),
          eq(attendanceSessions.period, period)
        )
      );

    const session = sessionRows[0] || null;
    const recordMap = new Map<
      number,
      { id: number; status: string; justification: string }
    >();

    if (session) {
      const records = await db
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.sessionId, session.id));
      for (const rec of records) {
        recordMap.set(rec.studentId, {
          id: rec.id,
          status: rec.status,
          justification: rec.justification,
        });
      }
    }

    const dayOfWeek = getDayOfWeekFromIsoDate(date);
    const [subRows, schedRows] = await Promise.all([
      db
        .select({
          id: sessionSubstitutions.id,
          room: sessionSubstitutions.room,
          subject: sessionSubstitutions.subject,
          reasonType: sessionSubstitutions.reasonType,
          absentTeacherName: sessionSubstitutions.absentTeacherName,
          originalDate: sessionSubstitutions.originalDate,
          originalPeriod: sessionSubstitutions.originalPeriod,
          substituteTeacherId: sessionSubstitutions.substituteTeacherId,
        })
        .from(sessionSubstitutions)
        .where(
          and(
            eq(sessionSubstitutions.classId, classId),
            eq(sessionSubstitutions.date, date),
            eq(sessionSubstitutions.period, period)
          )
        )
        .limit(1),
      dayOfWeek >= 0 && dayOfWeek <= 4
        ? db
            .select({
              id: teacherSchedules.id,
              room: teacherSchedules.room,
              subject: teacherSchedules.subject,
              teacherAccountId: teacherSchedules.teacherAccountId,
            })
            .from(teacherSchedules)
            .where(
              and(
                eq(teacherSchedules.classId, classId),
                eq(teacherSchedules.dayOfWeek, dayOfWeek),
                eq(teacherSchedules.period, period)
              )
            )
            .limit(1)
        : Promise.resolve([]),
    ]);

    const sub = subRows[0] || null;
    const sched = schedRows[0] || null;

    return {
      classItem,
      session,
      scheduleSlot: sub
        ? {
            source: 'substitution' as const,
            room: sub.room || classItem.room,
            subject: sub.subject || classItem.subject,
            isSubstitution: true,
            reasonType: sub.reasonType,
            absentTeacherName: sub.absentTeacherName,
            originalDate: sub.originalDate,
            originalPeriod: sub.originalPeriod,
          }
        : sched
        ? {
            source: 'regular' as const,
            room: sched.room || classItem.room,
            subject: sched.subject || classItem.subject,
            isSubstitution: false,
            reasonType: null,
            absentTeacherName: '',
            originalDate: '',
            originalPeriod: '',
          }
        : null,
      roster: studentRows.map((student) => {
        const existing = recordMap.get(student.id);
        const status = (existing?.status as AttendanceStatus) || 'present';
        return {
          student,
          recordId: existing?.id || null,
          status,
          justification: existing?.justification || '',
          isJustified: status === 'excused',
        };
      }),
    };
  } catch (error) {
    console.error('Database query failed in getAttendanceSessionRoster:', error);
    throw new Error('تعذر جلب قائمة المناداة للحصة.', { cause: error });
  }
}

export async function submitAttendanceSession(
  input: {
    classId: number;
    date: string;
    period: string;
    subject?: string;
    notes?: string;
    isDutyCover?: boolean;
    absentTeacherName?: string;
    entries: Array<{
      studentId: number;
      status: string;
      justification?: string;
    }>;
  },
  account: PublicAccount
) {
  try {
    const db = getDb();
    const classItem = await verifyClassAccess(input.classId, account);
    if (!classItem) return null;

    const isDuty =
      account.role === 'supervisor' || Boolean(input.isDutyCover);
    const cleanAbsentTeacher = (input.absentTeacherName || '').trim();
    if (isDuty && cleanAbsentTeacher.length < 2) {
      throw new Error('يرجى كتابة اسم الأستاذ الغائب لتسجيل حصة المداومة.');
    }

    const actorKey = `account:${account.id}`;
    const actorName = account.fullName || account.username;
    const recordedByDisplay = isDuty ? `${actorName} (مداومة)` : actorName;
    const resolvedSubject = (
      input.subject ||
      classItem.subject ||
      (account.role === 'teacher' ? account.subject : '') ||
      ''
    ).trim();

    const [session] = await db
      .insert(attendanceSessions)
      .values({
        classId: input.classId,
        date: input.date,
        period: input.period,
        subject: resolvedSubject,
        teacherUid: actorKey,
        teacherName: actorName,
        isDutyCover: isDuty,
        absentTeacherName: isDuty ? cleanAbsentTeacher : '',
        supervisorAccountId: isDuty ? account.id : null,
        supervisorName: isDuty ? actorName : '',
        notes: (input.notes || '').trim(),
        submittedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          attendanceSessions.classId,
          attendanceSessions.date,
          attendanceSessions.period,
        ],
        set: {
          subject: resolvedSubject,
          teacherUid: actorKey,
          teacherName: actorName,
          isDutyCover: isDuty,
          absentTeacherName: isDuty ? cleanAbsentTeacher : '',
          supervisorAccountId: isDuty ? account.id : null,
          supervisorName: isDuty ? actorName : '',
          notes: (input.notes || '').trim(),
          submittedAt: new Date(),
        },
      })
      .returning();

    const validStudentRows = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.classId, input.classId));

    const existingRecords = await db
      .select({
        studentId: attendanceRecords.studentId,
        status: attendanceRecords.status,
        justification: attendanceRecords.justification,
      })
      .from(attendanceRecords)
      .where(eq(attendanceRecords.sessionId, session.id));

    const existingRecordMap = new Map(
      existingRecords.map((r) => [r.studentId, r])
    );

    const entryMap = new Map<
      number,
      { status: string; justification?: string }
    >();
    for (const entry of input.entries) {
      if (Number.isInteger(Number(entry.studentId))) {
        entryMap.set(Number(entry.studentId), entry);
      }
    }

    const isAdminActor = account.role === 'admin';
    let updatedCount = 0;

    // Any student not explicitly marked absent or late is automatically recorded as present
    for (const student of validStudentRows) {
      const entry = entryMap.get(student.id);
      const existing = existingRecordMap.get(student.id);

      let cleanStatus = 'present';
      let cleanJust = '';

      if (entry) {
        const rawStatus = VALID_STATUSES.has(entry.status)
          ? entry.status
          : 'present';
        if (isAdminActor) {
          cleanStatus = rawStatus;
          cleanJust = (entry.justification || '').trim();
        } else {
          // Teachers & supervisors only mark absent or late (default present); justification belongs to Admin Dashboard
          cleanStatus = rawStatus === 'excused' ? 'absent' : rawStatus;
          cleanJust = '';
        }
      }

      // Preserve Admin Dashboard justification if a teacher/supervisor re-saves roll call
      if (!isAdminActor && existing?.status === 'excused') {
        cleanStatus = 'excused';
        cleanJust = existing.justification || '';
      }

      await db
        .insert(attendanceRecords)
        .values({
          sessionId: session.id,
          classId: input.classId,
          studentId: student.id,
          date: input.date,
          period: input.period,
          status: cleanStatus,
          justification: cleanJust,
          recordedByUid: actorKey,
          recordedByName: recordedByDisplay,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [attendanceRecords.sessionId, attendanceRecords.studentId],
          set: {
            status: cleanStatus,
            justification: cleanJust,
            recordedByUid: actorKey,
            recordedByName: recordedByDisplay,
            updatedAt: new Date(),
          },
        });
      updatedCount += 1;
    }

    return { session, updatedCount };
  } catch (error) {
    console.error('Database query failed in submitAttendanceSession:', error);
    if (
      error instanceof Error &&
      error.message.includes('يرجى كتابة اسم الأستاذ الغائب')
    ) {
      throw error;
    }
    throw new Error('تعذر حفظ ورقة الغيابات.', { cause: error });
  }
}

export async function getAttendanceLogs(
  filters: {
    date?: string;
    classId?: number;
    status?: string;
    search?: string;
  },
  account: PublicAccount
) {
  try {
    const db = getDb();
    const authClasses = await getAuthorizedClasses(account);
    if (authClasses.length === 0) return [];

    const authClassIds = authClasses.map((c) => c.id);
    if (filters.classId && !authClassIds.includes(filters.classId)) {
      return [];
    }

    const conditions = [
      filters.classId
        ? eq(attendanceRecords.classId, filters.classId)
        : inArray(attendanceRecords.classId, authClassIds),
    ];

    if (filters.date) {
      conditions.push(eq(attendanceRecords.date, filters.date));
    }
    if (filters.status && filters.status !== 'all') {
      conditions.push(eq(attendanceRecords.status, filters.status));
    }

    const rows = await db
      .select({
        id: attendanceRecords.id,
        sessionId: attendanceRecords.sessionId,
        classId: attendanceRecords.classId,
        studentId: attendanceRecords.studentId,
        date: attendanceRecords.date,
        period: attendanceRecords.period,
        status: attendanceRecords.status,
        justification: attendanceRecords.justification,
        recordedByName: attendanceRecords.recordedByName,
        updatedAt: attendanceRecords.updatedAt,
        studentName: students.fullName,
        studentCode: students.studentCode,
        guardianName: students.guardianName,
        guardianPhone: students.guardianPhone,
        className: classes.name,
        gradeLevel: classes.gradeLevel,
        classSubject: classes.subject,
        sessionSubject: attendanceSessions.subject,
        isDutyCover: attendanceSessions.isDutyCover,
        absentTeacherName: attendanceSessions.absentTeacherName,
        supervisorName: attendanceSessions.supervisorName,
      })
      .from(attendanceRecords)
      .innerJoin(students, eq(attendanceRecords.studentId, students.id))
      .innerJoin(classes, eq(attendanceRecords.classId, classes.id))
      .innerJoin(
        attendanceSessions,
        eq(attendanceRecords.sessionId, attendanceSessions.id)
      )
      .where(and(...conditions))
      .orderBy(desc(attendanceRecords.date), desc(attendanceRecords.updatedAt));

    const mappedRows = rows.map(({ classSubject, sessionSubject, ...rest }) => ({
      ...rest,
      subject: sessionSubject || classSubject || '',
    }));

    const searchTerm = (filters.search || '').trim().toLowerCase();
    if (!searchTerm) return mappedRows;

    return mappedRows.filter(
      (r) =>
        r.studentName.toLowerCase().includes(searchTerm) ||
        r.studentCode.toLowerCase().includes(searchTerm) ||
        r.className.toLowerCase().includes(searchTerm) ||
        r.absentTeacherName.toLowerCase().includes(searchTerm) ||
        r.supervisorName.toLowerCase().includes(searchTerm)
    );
  } catch (error) {
    console.error('Database query failed in getAttendanceLogs:', error);
    throw new Error('تعذر جلب سجل الغيابات.', { cause: error });
  }
}

export async function getDutyCoverSessions(filters?: {
  date?: string;
  classId?: number;
  search?: string;
}) {
  try {
    const db = getDb();
    const conditions = [eq(attendanceSessions.isDutyCover, true)];
    if (filters?.date) {
      conditions.push(eq(attendanceSessions.date, filters.date));
    }
    if (filters?.classId && Number.isInteger(filters.classId)) {
      conditions.push(eq(attendanceSessions.classId, filters.classId));
    }

    const sessionRows = await db
      .select({
        id: attendanceSessions.id,
        classId: attendanceSessions.classId,
        className: classes.name,
        gradeLevel: classes.gradeLevel,
        room: classes.room,
        date: attendanceSessions.date,
        period: attendanceSessions.period,
        subject: attendanceSessions.subject,
        absentTeacherName: attendanceSessions.absentTeacherName,
        supervisorAccountId: attendanceSessions.supervisorAccountId,
        supervisorName: attendanceSessions.supervisorName,
        notes: attendanceSessions.notes,
        submittedAt: attendanceSessions.submittedAt,
      })
      .from(attendanceSessions)
      .innerJoin(classes, eq(attendanceSessions.classId, classes.id))
      .where(and(...conditions))
      .orderBy(desc(attendanceSessions.date), desc(attendanceSessions.submittedAt))
      .limit(100);

    if (sessionRows.length === 0) {
      return [];
    }

    const sessionIds = sessionRows.map((s) => s.id);
    const records = await db
      .select({
        sessionId: attendanceRecords.sessionId,
        status: attendanceRecords.status,
      })
      .from(attendanceRecords)
      .where(inArray(attendanceRecords.sessionId, sessionIds));

    const countsMap = new Map<
      number,
      { present: number; absent: number; late: number; excused: number }
    >();
    for (const r of records) {
      const curr = countsMap.get(r.sessionId) || {
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
      };
      if (r.status === 'present') curr.present += 1;
      else if (r.status === 'absent') curr.absent += 1;
      else if (r.status === 'late') curr.late += 1;
      else if (r.status === 'excused') curr.excused += 1;
      countsMap.set(r.sessionId, curr);
    }

    const mapped = sessionRows.map((s) => ({
      ...s,
      counts: countsMap.get(s.id) || {
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
      },
    }));

    const searchTerm = (filters?.search || '').trim().toLowerCase();
    if (!searchTerm) return mapped;

    return mapped.filter(
      (s) =>
        s.className.toLowerCase().includes(searchTerm) ||
        s.absentTeacherName.toLowerCase().includes(searchTerm) ||
        s.supervisorName.toLowerCase().includes(searchTerm) ||
        s.subject.toLowerCase().includes(searchTerm) ||
        s.notes.toLowerCase().includes(searchTerm)
    );
  } catch (error) {
    console.error('Database query failed in getDutyCoverSessions:', error);
    throw new Error('تعذر جلب سجل حصص المداومة.', { cause: error });
  }
}

export async function updateAttendanceRecordEntry(
  recordId: number,
  input: { status?: string; justification?: string },
  account: PublicAccount
) {
  try {
    if (account.role !== 'admin') {
      return null;
    }
    const db = getDb();
    const rows = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.id, recordId));
    const record = rows[0];
    if (!record) return null;

    const nextStatus =
      input.status && VALID_STATUSES.has(input.status)
        ? input.status
        : record.status;

    const [updated] = await db
      .update(attendanceRecords)
      .set({
        status: nextStatus,
        ...(input.justification !== undefined
          ? { justification: input.justification.trim() }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, recordId))
      .returning();

    return updated;
  } catch (error) {
    console.error('Database query failed in updateAttendanceRecordEntry:', error);
    throw new Error('تعذر تحديث حالة الغياب.', { cause: error });
  }
}

export async function getAbsenceAlertThreshold(): Promise<number> {
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(schoolSettings)
      .orderBy(schoolSettings.id)
      .limit(1);
    return rows[0]?.absenceAlertThreshold ?? 2;
  } catch (error) {
    console.error('Database query failed in getAbsenceAlertThreshold:', error);
    return 2;
  }
}

export async function updateAbsenceAlertThreshold(
  threshold: number
): Promise<number> {
  try {
    const db = getDb();
    const clamped = Math.max(1, Math.min(30, Math.round(threshold)));
    const existing = await db
      .select()
      .from(schoolSettings)
      .orderBy(schoolSettings.id)
      .limit(1);

    if (existing.length === 0) {
      const [inserted] = await db
        .insert(schoolSettings)
        .values({
          absenceAlertThreshold: clamped,
          updatedAt: new Date(),
        })
        .returning();
      return inserted.absenceAlertThreshold;
    }

    const [updated] = await db
      .update(schoolSettings)
      .set({
        absenceAlertThreshold: clamped,
        updatedAt: new Date(),
      })
      .where(eq(schoolSettings.id, existing[0].id))
      .returning();

    return updated.absenceAlertThreshold;
  } catch (error) {
    console.error(
      'Database query failed in updateAbsenceAlertThreshold:',
      error
    );
    throw new Error('تعذر حفظ عتبة التنبيه.', { cause: error });
  }
}

export async function issueStudentAbsenceNotice(
  input: {
    studentId: number;
    stage: string;
    absentDaysAtIssue?: number;
    notes?: string;
  },
  account: PublicAccount
) {
  try {
    if (account.role !== 'admin') {
      return null;
    }
    if (!VALID_NOTICE_STAGES.has(input.stage)) {
      throw new Error('مرحلة الإشعار المحددة غير صالحة.');
    }

    const db = getDb();
    const studentRows = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.id, input.studentId))
      .limit(1);
    if (studentRows.length === 0) {
      return null;
    }

    const cleanNotes = (input.notes || '').trim();
    const daysCount = Math.max(0, Math.round(Number(input.absentDaysAtIssue) || 0));

    const [saved] = await db
      .insert(studentAbsenceNotices)
      .values({
        studentId: input.studentId,
        stage: input.stage,
        absentDaysAtIssue: daysCount,
        issuedByAccountId: account.id,
        issuedByName: account.fullName || account.username,
        notes: cleanNotes,
        issuedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [studentAbsenceNotices.studentId, studentAbsenceNotices.stage],
        set: {
          absentDaysAtIssue: daysCount,
          issuedByAccountId: account.id,
          issuedByName: account.fullName || account.username,
          notes: cleanNotes,
          issuedAt: new Date(),
        },
      })
      .returning();

    return saved;
  } catch (error: any) {
    if (error?.message === 'مرحلة الإشعار المحددة غير صالحة.') {
      throw error;
    }
    console.error('Database query failed in issueStudentAbsenceNotice:', error);
    throw new Error('تعذر توثيق إشعار الغياب.', { cause: error });
  }
}

export async function deleteStudentAbsenceNotice(noticeId: number) {
  try {
    const db = getDb();
    const existing = await db
      .select({ id: studentAbsenceNotices.id })
      .from(studentAbsenceNotices)
      .where(eq(studentAbsenceNotices.id, noticeId))
      .limit(1);
    if (existing.length === 0) {
      return false;
    }
    await db
      .delete(studentAbsenceNotices)
      .where(eq(studentAbsenceNotices.id, noticeId));
    return true;
  } catch (error) {
    console.error('Database query failed in deleteStudentAbsenceNotice:', error);
    throw new Error('تعذر حذف سجل الإشعار.', { cause: error });
  }
}

export async function getAnalyticsSummary(
  account: PublicAccount,
  todayDate: string
) {
  try {
    const db = getDb();
    const alertThreshold = await getAbsenceAlertThreshold();
    const authClasses = await getAuthorizedClasses(account);
    if (authClasses.length === 0) {
      return {
        totalClasses: 0,
        totalStudents: 0,
        alertThreshold,
        exceededAlertsCount: 0,
        approachingAlertsCount: 0,
        today: {
          totalMarked: 0,
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
          attendanceRate: 100,
          sessionsSubmittedToday: 0,
        },
        trend7Days: [],
        chronicAbsentees: [],
        escalationSummary: {
          notice1Count: 0,
          notice2Count: 0,
          formalWarningCount: 0,
          strikeOffCount: 0,
          monitoringCount: 0,
          activeAlertsCount: 0,
          pendingActionCount: 0,
        },
        absenceAlerts: [],
        recentSessions: [],
        classBreakdown: [],
        pendingJustifications: [],
      };
    }

    const classIds = authClasses.map((c) => c.id);
    const classMap = new Map(authClasses.map((c) => [c.id, c]));

    const allStudents = await db
      .select()
      .from(students)
      .where(inArray(students.classId, classIds));

    const allRecords = await db
      .select()
      .from(attendanceRecords)
      .where(inArray(attendanceRecords.classId, classIds));

    const recentSessionRows = await db
      .select()
      .from(attendanceSessions)
      .where(inArray(attendanceSessions.classId, classIds))
      .orderBy(desc(attendanceSessions.submittedAt))
      .limit(12);

    const todayRecords = allRecords.filter((r) => r.date === todayDate);
    const todayPresent = todayRecords.filter((r) => r.status === 'present').length;
    const todayAbsent = todayRecords.filter((r) => r.status === 'absent').length;
    const todayLate = todayRecords.filter((r) => r.status === 'late').length;
    const todayExcused = todayRecords.filter((r) => r.status === 'excused').length;
    const todayTotal = todayRecords.length;
    const todayRate =
      todayTotal > 0
        ? Math.round(((todayPresent + todayLate) / todayTotal) * 100)
        : 100;

    const sessionsSubmittedToday = recentSessionRows.filter(
      (s) => s.date === todayDate
    ).length;

    const schoolDates: string[] = [];
    const cursor = new Date(`${todayDate}T00:00:00Z`);
    while (schoolDates.length < 5) {
      const dayOfWeek = cursor.getUTCDay();
      if (dayOfWeek !== 5 && dayOfWeek !== 6) {
        schoolDates.push(cursor.toISOString().slice(0, 10));
      }
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    schoolDates.reverse();

    const trend7Days = schoolDates.map((dateStr) => {
      const dayRecs = allRecords.filter((r) => r.date === dateStr);
      const present = dayRecs.filter((r) => r.status === 'present').length;
      const absent = dayRecs.filter((r) => r.status === 'absent').length;
      const late = dayRecs.filter((r) => r.status === 'late').length;
      const excused = dayRecs.filter((r) => r.status === 'excused').length;
      const total = dayRecs.length;
      const rate = total > 0 ? Math.round(((present + late) / total) * 100) : null;
      return {
        date: dateStr,
        present,
        absent,
        late,
        excused,
        total,
        rate,
      };
    });

    const studentIds = allStudents.map((s) => s.id);
    const noticeRows =
      studentIds.length > 0
        ? await db
            .select()
            .from(studentAbsenceNotices)
            .where(inArray(studentAbsenceNotices.studentId, studentIds))
        : [];

    const noticesByStudent = new Map<
      number,
      Array<{
        id: number;
        studentId: number;
        stage: IssuedAbsenceNoticeStage;
        absentDaysAtIssue: number;
        issuedByName: string;
        notes: string;
        issuedAt: string;
      }>
    >();
    for (const n of noticeRows) {
      if (!VALID_NOTICE_STAGES.has(n.stage)) continue;
      const list = noticesByStudent.get(n.studentId) || [];
      list.push({
        id: n.id,
        studentId: n.studentId,
        stage: n.stage as IssuedAbsenceNoticeStage,
        absentDaysAtIssue: n.absentDaysAtIssue,
        issuedByName: n.issuedByName,
        notes: n.notes,
        issuedAt: n.issuedAt.toISOString(),
      });
      noticesByStudent.set(n.studentId, list);
    }

    const studentAbsences = new Map<
      number,
      {
        unexplained: number;
        unexplainedDates: Set<string>;
        excused: number;
        late: number;
        total: number;
        lastUnexplainedDate: string;
      }
    >();
    for (const r of allRecords) {
      const curr = studentAbsences.get(r.studentId) || {
        unexplained: 0,
        unexplainedDates: new Set<string>(),
        excused: 0,
        late: 0,
        total: 0,
        lastUnexplainedDate: '',
      };
      curr.total += 1;
      const cleanJust = (r.justification || '').trim();
      const isUnexplained =
        r.status === 'absent' &&
        (cleanJust === '' || cleanJust === 'غير مبرر');

      if (isUnexplained) {
        curr.unexplained += 1;
        curr.unexplainedDates.add(r.date);
        if (r.date > curr.lastUnexplainedDate) {
          curr.lastUnexplainedDate = r.date;
        }
      } else if (r.status === 'excused' || r.status === 'absent') {
        curr.excused += 1;
      } else if (r.status === 'late') {
        curr.late += 1;
      }
      studentAbsences.set(r.studentId, curr);
    }

    const absenceAlerts = allStudents
      .map((s) => {
        const stats = studentAbsences.get(s.id) || {
          unexplained: 0,
          unexplainedDates: new Set<string>(),
          excused: 0,
          late: 0,
          total: 0,
          lastUnexplainedDate: '',
        };
        const cls = classMap.get(s.classId);
        const absentDaysCount = stats.unexplainedDates.size;
        const absentDates = Array.from(stats.unexplainedDates).sort();
        const escalation = resolveAbsenceEscalation(absentDaysCount);
        const studentNotices = noticesByStudent.get(s.id) || [];
        const hasCurrentStageNotice =
          escalation.stage !== 'normal' &&
          escalation.stage !== 'monitoring' &&
          studentNotices.some((n) => n.stage === escalation.stage);

        return {
          studentId: s.id,
          studentName: s.fullName,
          studentCode: s.studentCode,
          guardianName: s.guardianName,
          guardianPhone: s.guardianPhone,
          className: cls?.name || '',
          classId: s.classId,
          gradeLevel: cls?.gradeLevel || '',
          absentDaysCount,
          unexcusedCount: stats.unexplained,
          excusedCount: stats.excused,
          lateCount: stats.late,
          totalSessions: stats.total,
          lastUnexplainedDate: stats.lastUnexplainedDate,
          absentDates,
          escalationStage: escalation.stage,
          nextStage: escalation.nextStage,
          daysToNextStage: escalation.daysToNextStage,
          pendingAction:
            escalation.stage !== 'normal' &&
            escalation.stage !== 'monitoring' &&
            !hasCurrentStageNotice,
          issuedNotices: studentNotices,
        };
      })
      .filter((s) => s.absentDaysCount >= 1)
      .sort((a, b) => {
        if (b.absentDaysCount !== a.absentDaysCount) {
          return b.absentDaysCount - a.absentDaysCount;
        }
        return b.unexcusedCount - a.unexcusedCount;
      });

    const notice1Count = absenceAlerts.filter(
      (s) => s.escalationStage === 'notice_1'
    ).length;
    const notice2Count = absenceAlerts.filter(
      (s) => s.escalationStage === 'notice_2'
    ).length;
    const formalWarningCount = absenceAlerts.filter(
      (s) => s.escalationStage === 'formal_warning'
    ).length;
    const strikeOffCount = absenceAlerts.filter(
      (s) => s.escalationStage === 'strike_off'
    ).length;
    const monitoringCount = absenceAlerts.filter(
      (s) => s.escalationStage === 'monitoring'
    ).length;
    const activeAlertsCount =
      notice1Count + notice2Count + formalWarningCount + strikeOffCount;
    const pendingActionCount = absenceAlerts.filter((s) => s.pendingAction).length;

    const escalationSummary = {
      notice1Count,
      notice2Count,
      formalWarningCount,
      strikeOffCount,
      monitoringCount,
      activeAlertsCount,
      pendingActionCount,
    };

    const evaluatedAlerts = allStudents
      .map((s) => {
        const stats = studentAbsences.get(s.id) || {
          unexplained: 0,
          unexplainedDates: new Set<string>(),
          excused: 0,
          late: 0,
          total: 0,
          lastUnexplainedDate: '',
        };
        const cls = classMap.get(s.classId);
        let alertLevel: 'critical' | 'exceeded' | 'approaching' | 'normal' =
          'normal';
        if (stats.unexplained >= alertThreshold + 2) {
          alertLevel = 'critical';
        } else if (stats.unexplained > alertThreshold) {
          alertLevel = 'exceeded';
        } else if (stats.unexplained === alertThreshold) {
          alertLevel = 'approaching';
        }
        return {
          studentId: s.id,
          studentName: s.fullName,
          studentCode: s.studentCode,
          guardianName: s.guardianName,
          guardianPhone: s.guardianPhone,
          className: cls?.name || '',
          classId: s.classId,
          unexcusedCount: stats.unexplained,
          excusedCount: stats.excused,
          lateCount: stats.late,
          totalSessions: stats.total,
          lastUnexplainedDate: stats.lastUnexplainedDate,
          alertLevel,
          excessCount: Math.max(0, stats.unexplained - alertThreshold),
        };
      })
      .filter((s) => s.alertLevel !== 'normal')
      .sort((a, b) => b.unexcusedCount - a.unexcusedCount);

    const exceededAlertsCount = evaluatedAlerts.filter(
      (s) => s.alertLevel === 'exceeded' || s.alertLevel === 'critical'
    ).length;
    const approachingAlertsCount = evaluatedAlerts.filter(
      (s) => s.alertLevel === 'approaching'
    ).length;
    const chronicAbsentees = evaluatedAlerts.slice(0, 20);

    const sessionAbsentMap = new Map<
      number,
      { absent: number; late: number; excused: number; present: number }
    >();
    for (const r of allRecords) {
      const curr = sessionAbsentMap.get(r.sessionId) || {
        absent: 0,
        late: 0,
        excused: 0,
        present: 0,
      };
      if (r.status === 'absent') curr.absent += 1;
      else if (r.status === 'late') curr.late += 1;
      else if (r.status === 'excused') curr.excused += 1;
      else if (r.status === 'present') curr.present += 1;
      sessionAbsentMap.set(r.sessionId, curr);
    }

    const recentSessions = recentSessionRows.map((s) => {
      const cls = classMap.get(s.classId);
      const counts = sessionAbsentMap.get(s.id) || {
        absent: 0,
        late: 0,
        excused: 0,
        present: 0,
      };
      return {
        id: s.id,
        classId: s.classId,
        className: cls?.name || '',
        gradeLevel: cls?.gradeLevel || '',
        date: s.date,
        period: s.period,
        subject: s.subject,
        teacherName: s.teacherName,
        isDutyCover: s.isDutyCover,
        absentTeacherName: s.absentTeacherName,
        supervisorName: s.supervisorName,
        notes: s.notes,
        submittedAt: s.submittedAt,
        counts,
      };
    });

    const classBreakdown = authClasses.map((c) => {
      const cRecs = allRecords.filter((r) => r.classId === c.id);
      const present = cRecs.filter((r) => r.status === 'present').length;
      const absent = cRecs.filter((r) => r.status === 'absent').length;
      const late = cRecs.filter((r) => r.status === 'late').length;
      const excused = cRecs.filter((r) => r.status === 'excused').length;
      const total = cRecs.length;
      const rate =
        total > 0 ? Math.round(((present + late) / total) * 100) : 100;
      return {
        id: c.id,
        name: c.name,
        gradeLevel: c.gradeLevel,
        teacherName: c.teacherName,
        studentCount: c.studentCount,
        absent,
        late,
        excused,
        attendanceRate: rate,
      };
    });

    const studentById = new Map(allStudents.map((s) => [s.id, s]));
    const pendingJustifications = allRecords
      .filter((r) => r.status === 'absent' || r.status === 'late')
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      })
      .slice(0, 20)
      .map((r) => {
        const st = studentById.get(r.studentId);
        const cls = classMap.get(r.classId);
        return {
          recordId: r.id,
          sessionId: r.sessionId,
          studentId: r.studentId,
          studentName: st?.fullName || '',
          studentCode: st?.studentCode || '',
          guardianName: st?.guardianName || '',
          guardianPhone: st?.guardianPhone || '',
          classId: r.classId,
          className: cls?.name || '',
          date: r.date,
          period: r.period,
          status: r.status as AttendanceStatus,
          justification: r.justification || '',
          recordedByName: r.recordedByName,
        };
      })
      .filter((item) => item.studentName.length > 0);

    return {
      totalClasses: authClasses.length,
      totalStudents: allStudents.length,
      alertThreshold,
      exceededAlertsCount,
      approachingAlertsCount,
      today: {
        totalMarked: todayTotal,
        present: todayPresent,
        absent: todayAbsent,
        late: todayLate,
        excused: todayExcused,
        attendanceRate: todayRate,
        sessionsSubmittedToday,
      },
      trend7Days,
      chronicAbsentees,
      escalationSummary,
      absenceAlerts: absenceAlerts.slice(0, 100),
      recentSessions,
      classBreakdown,
      pendingJustifications,
    };
  } catch (error) {
    console.error('Database query failed in getAnalyticsSummary:', error);
    throw new Error('تعذر احتساب إحصائيات الحضور والغياب.', { cause: error });
  }
}

export async function seedSampleSchoolData(adminAccount: PublicAccount) {
  try {
    const db = getDb();
    const existing = await db.select({ id: classes.id }).from(classes).limit(1);
    if (existing.length > 0) {
      return { alreadySeeded: true, createdClasses: 0 };
    }

    const teacherDisplayName = adminAccount.fullName || 'أ. خالد منصوري';

    const sampleClasses = [
      {
        name: 'الأولى متوسط — 1',
        gradeLevel: 'الأولى متوسط',
        subject: 'الرياضيات',
        room: 'القاعة 04',
        teacherName: teacherDisplayName,
        students: [
          { fullName: 'ياسين بن علي', code: '1AM-01', guardian: 'سمير بن علي', phone: '0551 24 88 10' },
          { fullName: 'مريم بوزيد', code: '1AM-02', guardian: 'عبد الكريم بوزيد', phone: '0662 41 19 32' },
          { fullName: 'أمين رحماني', code: '1AM-03', guardian: 'نور الدين رحماني', phone: '0770 15 67 04' },
          { fullName: 'سلمى قاسمي', code: '1AM-04', guardian: 'فتيحة قاسمي', phone: '0554 90 12 45' },
          { fullName: 'آدم بلقاسم', code: '1AM-05', guardian: 'عمر بلقاسم', phone: '0661 33 78 91' },
          { fullName: 'إيناس مرابط', code: '1AM-06', guardian: 'حسين مرابط', phone: '0772 84 20 11' },
          { fullName: 'عمران شريف', code: '1AM-07', guardian: 'رشيد شريف', phone: '0558 17 44 69' },
          { fullName: 'لينا حداد', code: '1AM-08', guardian: 'نبيل حداد', phone: '0665 72 53 08' },
        ],
      },
      {
        name: 'الثانية متوسط — 2',
        gradeLevel: 'الثانية متوسط',
        subject: 'اللغة العربية',
        room: 'القاعة 07',
        teacherName: teacherDisplayName,
        students: [
          { fullName: 'أيوب زروق', code: '2AM-01', guardian: 'محمد زروق', phone: '0550 61 30 22' },
          { fullName: 'نورهان عيساوي', code: '2AM-02', guardian: 'جمال عيساوي', phone: '0663 14 98 76' },
          { fullName: 'بلال سعودي', code: '2AM-03', guardian: 'مصطفى سعودي', phone: '0771 45 89 12' },
          { fullName: 'شهد منصوري', code: '2AM-04', guardian: 'سعاد منصوري', phone: '0559 27 64 31' },
          { fullName: 'زياد خليفي', code: '2AM-05', guardian: 'طارق خليفي', phone: '0664 88 15 49' },
          { fullName: 'رقية بوعلام', code: '2AM-06', guardian: 'عبد القادر بوعلام', phone: '0774 32 71 05' },
        ],
      },
      {
        name: 'الثالثة متوسط — 1',
        gradeLevel: 'الثالثة متوسط',
        subject: 'الفيزياء والتكنولوجيا',
        room: 'المخبر 1',
        teacherName: teacherDisplayName,
        students: [
          { fullName: 'صهيب كمال', code: '3AM-01', guardian: 'إبراهيم كمال', phone: '0552 74 11 90' },
          { fullName: 'يمنى حسيني', code: '3AM-02', guardian: 'توفيق حسيني', phone: '0660 28 63 54' },
          { fullName: 'وسيم بركات', code: '3AM-03', guardian: 'عادل بركات', phone: '0773 91 05 62' },
          { fullName: 'جنان عماري', code: '3AM-04', guardian: 'سعيد عماري', phone: '0556 38 77 14' },
          { fullName: 'رياض مخلوف', code: '3AM-05', guardian: 'وليد مخلوف', phone: '0667 12 49 80' },
        ],
      },
      {
        name: 'الرابعة متوسط — 3',
        gradeLevel: 'الرابعة متوسط',
        subject: 'العلوم الطبيعية',
        room: 'القاعة 12',
        teacherName: teacherDisplayName,
        students: [
          { fullName: 'فرح بن دحمان', code: '4AM-01', guardian: 'يوسف بن دحمان', phone: '0775 65 82 39' },
          { fullName: 'إلياس تومي', code: '4AM-02', guardian: 'فريد تومي', phone: '0553 96 42 18' },
          { fullName: 'ملاك جابري', code: '4AM-03', guardian: 'كمال جابري', phone: '0668 50 19 83' },
          { fullName: 'أنس بوقرة', code: '4AM-04', guardian: 'حكيم بوقرة', phone: '0555 41 29 77' },
          { fullName: 'تسنيم عاشور', code: '4AM-05', guardian: 'نبيلة عاشور', phone: '0669 18 33 04' },
        ],
      },
    ];

    const cursor = new Date();
    const dates: string[] = [];
    while (dates.length < 5) {
      const dayOfWeek = cursor.getUTCDay();
      if (dayOfWeek !== 5 && dayOfWeek !== 6) {
        dates.push(cursor.toISOString().slice(0, 10));
      }
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    dates.reverse();

    for (let cIdx = 0; cIdx < sampleClasses.length; cIdx++) {
      const cls = sampleClasses[cIdx];
      const [createdClass] = await db
        .insert(classes)
        .values({
          name: cls.name,
          gradeLevel: cls.gradeLevel,
          subject: cls.subject,
          room: cls.room,
          teacherName: cls.teacherName,
          teacherEmail: '',
          createdByUid: 'school',
        })
        .returning();

      const insertedStudents = await db
        .insert(students)
        .values(
          cls.students.map((s) => ({
            classId: createdClass.id,
            fullName: s.fullName,
            studentCode: s.code,
            guardianName: s.guardian,
            guardianPhone: s.phone,
          }))
        )
        .returning();

      for (let dIdx = 0; dIdx < dates.length; dIdx++) {
        const dateStr = dates[dIdx];
        const period =
          cIdx === 0
            ? '08:00 - 09:00'
            : cIdx === 1
            ? '09:00 - 10:00'
            : '10:15 - 11:15';
        const [session] = await db
          .insert(attendanceSessions)
          .values({
            classId: createdClass.id,
            date: dateStr,
            period,
            subject: cls.subject,
            teacherUid: `account:${adminAccount.id}`,
            teacherName: teacherDisplayName,
            notes:
              dIdx === dates.length - 1 ? 'تمت المناداة عبر تطبيق الأستاذ' : '',
            submittedAt: new Date(
              Date.now() - (dates.length - 1 - dIdx) * 86400000
            ),
          })
          .returning();

        const recordValues = insertedStudents.map((st, sIdx) => {
          let status: AttendanceStatus = 'present';
          let justification = '';
          if (sIdx === 0 && dIdx % 2 === 0) {
            status = 'absent';
            justification = dIdx === 0 ? 'غير مبرر' : '';
          } else if (sIdx === 2 && dIdx >= 2) {
            status = dIdx === 2 ? 'excused' : 'absent';
            justification = dIdx === 2 ? 'شهادة طبية' : 'غير مبرر';
          } else if (sIdx === 4 && dIdx === dates.length - 1) {
            status = 'late';
            justification = 'تأخر 10 دقائق';
          } else if (sIdx === 5 && dIdx === 1) {
            status = 'excused';
            justification = 'عذر عائلي';
          }
          return {
            sessionId: session.id,
            classId: createdClass.id,
            studentId: st.id,
            date: dateStr,
            period,
            status,
            justification,
            recordedByUid: `account:${adminAccount.id}`,
            recordedByName: teacherDisplayName,
          };
        });

        await db.insert(attendanceRecords).values(recordValues);
      }
    }

    return { alreadySeeded: false, createdClasses: sampleClasses.length };
  } catch (error) {
    console.error('Database query failed in seedSampleSchoolData:', error);
    throw new Error('تعذر تعبئة البيانات النموذجية.', { cause: error });
  }
}
