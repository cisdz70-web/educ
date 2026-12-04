import { Hono } from 'hono';
import {
  clearSessionCookie,
  requireAdmin,
  requireAuth,
  requireSupervisorOrAdmin,
  setSessionCookie,
  type AppEnv,
  type WorkerBindings,
} from '../middleware/auth.ts';
import { signSessionToken } from '../lib/auth-crypto.ts';
import {
  getDbEnvDiagnostics,
  redactConnectionStrings,
  runWithWorkerDb,
} from '../db/index.ts';
import { ensureNeonSchemaReady } from '../db/bootstrap-schema.ts';
import {
  authenticateWithCredentials,
  bootstrapAdminAccount,
  createSupervisorAccount,
  createTeacherAccount,
  deleteSupervisorAccount,
  deleteTeacherAccount,
  getAuthBootstrapStatus,
  listStaffTeachersForDuty,
  listSupervisorAccounts,
  listTeacherAccounts,
  updateSupervisorAccount,
  updateTeacherAccount,
} from '../db/accounts.ts';
import {
  addStudentsToClass,
  createClassRecord,
  deleteClassRecord,
  deleteStudentAbsenceNotice,
  deleteStudentRecord,
  getAnalyticsSummary,
  getAttendanceLogs,
  getAttendanceSessionRoster,
  getAuthorizedClasses,
  getClassStudentsWithStats,
  getDutyCoverSessions,
  issueStudentAbsenceNotice,
  seedSampleSchoolData,
  submitAttendanceSession,
  updateAbsenceAlertThreshold,
  updateAttendanceRecordEntry,
  updateClassRecord,
} from '../db/queries.ts';
import {
  createSessionSubstitution,
  deleteSessionSubstitution,
  deleteTeacherScheduleSlot,
  getClassFreeSlotsForDate,
  getTeacherWeeklySchedule,
  listAllWeeklySchedules,
  listSessionSubstitutions,
  resolveTeacherActiveSlot,
  upsertTeacherScheduleSlot,
} from '../db/schedules.ts';
import { getAlgiersServerDateTime } from '../lib/schedule-utils.ts';

export type { WorkerBindings };

function resolveCorsOrigin(
  requestOrigin: string | undefined,
  allowedOriginsRaw: string | undefined
): string {
  const raw = (allowedOriginsRaw || '').trim();
  if (!raw) {
    return '*';
  }
  const allowList = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (requestOrigin && allowList.includes(requestOrigin)) {
    return requestOrigin;
  }
  return allowList[0] || '*';
}

export function createApiApp() {
  const app = new Hono<AppEnv>();

  app.onError((err, c) => {
    console.error('Unhandled API error:', err);
    return c.json(
      { error: err?.message || 'حدث خطأ غير متوقع في الخادم.' },
      500
    );
  });

  // CORS for external Teacher mobile apps and decoupled frontends
  app.use('/api/*', async (c, next) => {
    const rawAllowedOrigins = c.env?.ALLOWED_ORIGINS;
    const allowedOrigin = resolveCorsOrigin(
      c.req.header('origin'),
      (typeof rawAllowedOrigins === 'string' ? rawAllowedOrigins : undefined) ??
        (typeof process !== 'undefined' ? process.env?.ALLOWED_ORIGINS : undefined)
    );
    c.header('Access-Control-Allow-Origin', allowedOrigin);
    if (allowedOrigin !== '*') {
      c.header('Vary', 'Origin');
    }
    c.header(
      'Access-Control-Allow-Methods',
      'GET, POST, PATCH, DELETE, OPTIONS'
    );
    c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (c.req.method === 'OPTIONS') {
      return c.body(null, 204);
    }
    await next();
  });

  app.get('/api/health', async (c) => {
    const diagnostics = await getDbEnvDiagnostics(c.env);
    return c.json({ ok: true, ...diagnostics });
  });

  // Scope per-request DB connection (Hyperdrive / Neon / local fallback) and ensure schema
  app.use('/api/*', async (c, next) => {
    if (c.req.path === '/api/health') {
      await next();
      return;
    }

    try {
      return await runWithWorkerDb(c.env || {}, async () => {
        await ensureNeonSchemaReady();
        await next();
      });
    } catch (error: any) {
      const safeMessage = redactConnectionStrings(
        error?.message ||
          'تعذر الاتصال بقاعدة بيانات Neon، يرجى التحقق من إعدادات الربط.'
      );
      console.error('Database initialization error:', safeMessage);
      return c.json({ error: safeMessage }, 503);
    }
  });

  // Public auth status & login / first-run admin bootstrap
  app.get('/api/auth/status', async (c) => {
    try {
      const status = await getAuthBootstrapStatus();
      return c.json(status);
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر التحقق من الحالة' },
        500
      );
    }
  });

  app.post('/api/auth/setup-admin', async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      const { username, fullName, password } = body || {};
      if (!username || !fullName || !password) {
        return c.json(
          { error: 'يرجى إدخال اسم المستخدم والاسم الكامل وكلمة المرور.' },
          400
        );
      }
      const result = await bootstrapAdminAccount({
        username: String(username),
        fullName: String(fullName),
        password: String(password),
      });
      if ('error' in result) {
        return c.json({ error: result.error }, 400);
      }
      const token = await signSessionToken(
        {
          accountId: result.account.id,
          username: result.account.username,
          role: result.account.role,
        },
        c.env
      );
      setSessionCookie(c, token);
      return c.json({ token, account: result.account }, 201);
    } catch (error: any) {
      return c.json({ error: error.message || 'تعذر إنشاء الحساب' }, 500);
    }
  });

  app.post('/api/auth/login', async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      const { username, password } = body || {};
      if (!username || !password) {
        return c.json(
          { error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' },
          400
        );
      }
      const account = await authenticateWithCredentials(
        String(username),
        String(password)
      );
      if (!account) {
        return c.json(
          { error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' },
          401
        );
      }
      const token = await signSessionToken(
        {
          accountId: account.id,
          username: account.username,
          role: account.role,
        },
        c.env
      );
      setSessionCookie(c, token);
      return c.json({ token, account });
    } catch (error: any) {
      return c.json({ error: error.message || 'تعذر تسجيل الدخول' }, 500);
    }
  });

  app.post('/api/auth/logout', (c) => {
    clearSessionCookie(c);
    return c.json({ success: true });
  });

  app.get('/api/me', requireAuth, (c) => {
    return c.json({ account: c.get('account') });
  });

  // Teacher Accounts Management (Admin only)
  app.get('/api/teachers', requireAuth, requireAdmin, async (c) => {
    try {
      const teachers = await listTeacherAccounts();
      return c.json({ teachers });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر جلب حسابات الأساتذة' },
        500
      );
    }
  });

  app.post('/api/teachers', requireAuth, requireAdmin, async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      const { username, fullName, subject, password, assignedClassIds } =
        body || {};
      if (!username || !fullName || !password) {
        return c.json(
          {
            error: 'يرجى إدخال اسم المستخدم والاسم الكامل وكلمة المرور للأستاذ.',
          },
          400
        );
      }
      const result = await createTeacherAccount({
        username: String(username),
        fullName: String(fullName),
        subject: subject ? String(subject) : '',
        password: String(password),
        assignedClassIds: Array.isArray(assignedClassIds)
          ? assignedClassIds.map(Number)
          : undefined,
      });
      if ('error' in result) {
        return c.json({ error: result.error }, 400);
      }
      return c.json({ teacher: result.account }, 201);
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر إنشاء حساب الأستاذ' },
        500
      );
    }
  });

  app.patch('/api/teachers/:id', requireAuth, requireAdmin, async (c) => {
    try {
      const teacherId = Number(c.req.param('id'));
      if (!Number.isInteger(teacherId) || teacherId <= 0) {
        return c.json({ error: 'معرّف الأستاذ غير صالح.' }, 400);
      }
      const body = await c.req.json().catch(() => ({}));
      const updated = await updateTeacherAccount(teacherId, body || {});
      if (!updated) {
        return c.json({ error: 'حساب الأستاذ غير موجود.' }, 404);
      }
      return c.json({ teacher: updated });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر تحديث حساب الأستاذ' },
        500
      );
    }
  });

  app.delete('/api/teachers/:id', requireAuth, requireAdmin, async (c) => {
    try {
      const teacherId = Number(c.req.param('id'));
      if (!Number.isInteger(teacherId) || teacherId <= 0) {
        return c.json({ error: 'معرّف الأستاذ غير صالح.' }, 400);
      }
      const deleted = await deleteTeacherAccount(teacherId);
      if (!deleted) {
        return c.json({ error: 'حساب الأستاذ غير موجود.' }, 404);
      }
      return c.json({ success: true });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر حذف حساب الأستاذ' },
        500
      );
    }
  });

  // Supervisor Accounts Management (Admin only)
  app.get('/api/supervisors', requireAuth, requireAdmin, async (c) => {
    try {
      const supervisors = await listSupervisorAccounts();
      return c.json({ supervisors });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر جلب حسابات مشرفي التربية' },
        500
      );
    }
  });

  app.post('/api/supervisors', requireAuth, requireAdmin, async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      const { username, fullName, subject, password } = body || {};
      if (!username || !fullName || !password) {
        return c.json(
          {
            error:
              'يرجى إدخال اسم المستخدم والاسم الكامل وكلمة المرور لمشرف التربية.',
          },
          400
        );
      }
      const result = await createSupervisorAccount({
        username: String(username),
        fullName: String(fullName),
        subject: subject ? String(subject) : '',
        password: String(password),
      });
      if ('error' in result) {
        return c.json({ error: result.error }, 400);
      }
      return c.json({ supervisor: result.account }, 201);
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر إنشاء حساب مشرف التربية' },
        500
      );
    }
  });

  app.patch('/api/supervisors/:id', requireAuth, requireAdmin, async (c) => {
    try {
      const supervisorId = Number(c.req.param('id'));
      if (!Number.isInteger(supervisorId) || supervisorId <= 0) {
        return c.json({ error: 'معرّف مشرف التربية غير صالح.' }, 400);
      }
      const body = await c.req.json().catch(() => ({}));
      const updated = await updateSupervisorAccount(supervisorId, body || {});
      if (!updated) {
        return c.json({ error: 'حساب مشرف التربية غير موجود.' }, 404);
      }
      return c.json({ supervisor: updated });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر تحديث حساب مشرف التربية' },
        500
      );
    }
  });

  app.delete('/api/supervisors/:id', requireAuth, requireAdmin, async (c) => {
    try {
      const supervisorId = Number(c.req.param('id'));
      if (!Number.isInteger(supervisorId) || supervisorId <= 0) {
        return c.json({ error: 'معرّف مشرف التربية غير صالح.' }, 400);
      }
      const deleted = await deleteSupervisorAccount(supervisorId);
      if (!deleted) {
        return c.json({ error: 'حساب مشرف التربية غير موجود.' }, 404);
      }
      return c.json({ success: true });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر حذف حساب مشرف التربية' },
        500
      );
    }
  });

  // Minimal active teacher list for Supervisor Duty Mode (Admin + Supervisors only)
  app.get(
    '/api/staff/teachers',
    requireAuth,
    requireSupervisorOrAdmin,
    async (c) => {
      try {
        const teachers = await listStaffTeachersForDuty();
        return c.json({ teachers });
      } catch (error: any) {
        return c.json(
          { error: error.message || 'تعذر جلب قائمة الأساتذة' },
          500
        );
      }
    }
  );

  // Duty-cover sessions log (Admin + Supervisors only)
  app.get(
    '/api/duty-sessions',
    requireAuth,
    requireSupervisorOrAdmin,
    async (c) => {
      try {
        const rawClassId = c.req.query('classId');
        const classId = rawClassId ? Number(rawClassId) : undefined;
        const date = c.req.query('date') || undefined;
        const search = c.req.query('search') || undefined;
        const sessions = await getDutyCoverSessions({ classId, date, search });
        return c.json({ sessions });
      } catch (error: any) {
        return c.json(
          { error: error.message || 'تعذر جلب سجل المداومات' },
          500
        );
      }
    }
  );

  // Classes
  app.get('/api/classes', requireAuth, async (c) => {
    try {
      const data = await getAuthorizedClasses(c.get('account'));
      return c.json({ classes: data });
    } catch (error: any) {
      return c.json({ error: error.message || 'حدث خطأ في الخادم' }, 500);
    }
  });

  app.post('/api/classes', requireAuth, requireAdmin, async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      const { name, gradeLevel, subject, room, teacherAccountId, teacherName } =
        body || {};
      if (!name || !gradeLevel) {
        return c.json(
          { error: 'يرجى إدخال اسم القسم والمستوى الدراسي.' },
          400
        );
      }
      const created = await createClassRecord({
        name: String(name),
        gradeLevel: String(gradeLevel),
        subject: subject ? String(subject) : '',
        room: room ? String(room) : '',
        teacherAccountId:
          teacherAccountId !== undefined &&
          teacherAccountId !== null &&
          teacherAccountId !== ''
            ? Number(teacherAccountId)
            : null,
        teacherName: teacherName ? String(teacherName) : '',
      });
      return c.json({ classItem: created }, 201);
    } catch (error: any) {
      return c.json({ error: error.message || 'تعذر إنشاء القسم' }, 500);
    }
  });

  app.patch('/api/classes/:id', requireAuth, requireAdmin, async (c) => {
    try {
      const classId = Number(c.req.param('id'));
      if (!Number.isInteger(classId) || classId <= 0) {
        return c.json({ error: 'معرّف القسم غير صالح.' }, 400);
      }
      const body = await c.req.json().catch(() => ({}));
      const updated = await updateClassRecord(classId, {
        ...(body.name !== undefined ? { name: String(body.name) } : {}),
        ...(body.gradeLevel !== undefined
          ? { gradeLevel: String(body.gradeLevel) }
          : {}),
        ...(body.subject !== undefined
          ? { subject: String(body.subject) }
          : {}),
        ...(body.room !== undefined ? { room: String(body.room) } : {}),
        ...(body.teacherName !== undefined
          ? { teacherName: String(body.teacherName) }
          : {}),
        ...(body.teacherAccountId !== undefined
          ? {
              teacherAccountId:
                body.teacherAccountId === null || body.teacherAccountId === ''
                  ? null
                  : Number(body.teacherAccountId),
            }
          : {}),
      });
      if (!updated) {
        return c.json({ error: 'القسم غير موجود.' }, 404);
      }
      return c.json({ classItem: updated });
    } catch (error: any) {
      return c.json({ error: error.message || 'تعذر تحديث القسم' }, 500);
    }
  });

  app.delete('/api/classes/:id', requireAuth, requireAdmin, async (c) => {
    try {
      const classId = Number(c.req.param('id'));
      if (!Number.isInteger(classId) || classId <= 0) {
        return c.json({ error: 'معرّف القسم غير صالح.' }, 400);
      }
      const deleted = await deleteClassRecord(classId);
      if (!deleted) {
        return c.json({ error: 'القسم غير موجود.' }, 404);
      }
      return c.json({ success: true });
    } catch (error: any) {
      return c.json({ error: error.message || 'تعذر حذف القسم' }, 500);
    }
  });

  // Students
  app.get('/api/classes/:id/students', requireAuth, async (c) => {
    try {
      const classId = Number(c.req.param('id'));
      if (!Number.isInteger(classId) || classId <= 0) {
        return c.json({ error: 'معرّف القسم غير صالح.' }, 400);
      }
      const result = await getClassStudentsWithStats(classId, c.get('account'));
      if (!result) {
        return c.json({ error: 'غير مصرح بالوصول إلى هذا القسم.' }, 403);
      }
      return c.json(result);
    } catch (error: any) {
      return c.json({ error: error.message || 'تعذر جلب التلاميذ' }, 500);
    }
  });

  app.post(
    '/api/classes/:id/students',
    requireAuth,
    requireAdmin,
    async (c) => {
      try {
        const classId = Number(c.req.param('id'));
        if (!Number.isInteger(classId) || classId <= 0) {
          return c.json({ error: 'معرّف القسم غير صالح.' }, 400);
        }
        const body = await c.req.json().catch(() => ({}));
        const items = Array.isArray(body?.students) ? body.students : [body];
        if (!items.length || !items[0]?.fullName) {
          return c.json({ error: 'يرجى إدخال اسم التلميذ.' }, 400);
        }
        const created = await addStudentsToClass(classId, items);
        if (!created) {
          return c.json({ error: 'القسم غير موجود.' }, 404);
        }
        return c.json({ students: created }, 201);
      } catch (error: any) {
        return c.json({ error: error.message || 'تعذر إضافة التلاميذ' }, 500);
      }
    }
  );

  app.delete('/api/students/:id', requireAuth, requireAdmin, async (c) => {
    try {
      const studentId = Number(c.req.param('id'));
      if (!Number.isInteger(studentId) || studentId <= 0) {
        return c.json({ error: 'معرّف التلميذ غير صالح.' }, 400);
      }
      const deleted = await deleteStudentRecord(studentId);
      if (!deleted) {
        return c.json({ error: 'التلميذ غير موجود.' }, 404);
      }
      return c.json({ success: true });
    } catch (error: any) {
      return c.json({ error: error.message || 'تعذر حذف التلميذ' }, 500);
    }
  });

  // Attendance roll-call session
  app.get('/api/attendance/session', requireAuth, async (c) => {
    try {
      const classId = Number(c.req.query('classId'));
      const date = String(
        c.req.query('date') || new Date().toISOString().slice(0, 10)
      );
      const period = String(c.req.query('period') || '08:00 - 09:00');
      if (!Number.isInteger(classId) || classId <= 0) {
        return c.json({ error: 'يرجى اختيار القسم.' }, 400);
      }
      const data = await getAttendanceSessionRoster(
        classId,
        date,
        period,
        c.get('account')
      );
      if (!data) {
        return c.json({ error: 'غير مصرح بالوصول إلى هذا القسم.' }, 403);
      }
      return c.json(data);
    } catch (error: any) {
      return c.json({ error: error.message || 'تعذر جلب الحصة' }, 500);
    }
  });

  app.post('/api/attendance/session', requireAuth, async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      const {
        classId,
        date,
        period,
        subject,
        notes,
        isDutyCover,
        is_duty_cover,
        absentTeacherName,
        absent_teacher_name,
        absentTeacher,
        entries,
      } = body || {};
      const parsedClassId = Number(classId);
      if (
        !Number.isInteger(parsedClassId) ||
        parsedClassId <= 0 ||
        !date ||
        !period ||
        !Array.isArray(entries)
      ) {
        return c.json({ error: 'بيانات ورقة الغياب غير مكتملة.' }, 400);
      }
      const account = c.get('account');
      const effectiveDutyCover =
        account.role === 'supervisor' ||
        Boolean(isDutyCover ?? is_duty_cover);
      const rawAbsentTeacher =
        absentTeacherName ?? absent_teacher_name ?? absentTeacher;
      const cleanAbsentTeacher =
        typeof rawAbsentTeacher === 'string' ? rawAbsentTeacher.trim() : '';

      if (effectiveDutyCover && cleanAbsentTeacher.length < 2) {
        return c.json(
          { error: 'يرجى كتابة اسم الأستاذ الغائب لتسجيل حصة المداومة.' },
          400
        );
      }

      const result = await submitAttendanceSession(
        {
          classId: parsedClassId,
          date: String(date),
          period: String(period),
          subject: subject ? String(subject) : undefined,
          notes: notes ? String(notes) : '',
          isDutyCover: effectiveDutyCover,
          absentTeacherName: cleanAbsentTeacher,
          entries,
        },
        account
      );
      if (!result) {
        return c.json(
          { error: 'غير مصرح بتسجيل الغياب لهذا القسم.' },
          403
        );
      }
      return c.json(result);
    } catch (error: any) {
      const message = error?.message || 'تعذر حفظ ورقة الغياب';
      const status = message.includes('يرجى كتابة اسم الأستاذ الغائب')
        ? 400
        : 500;
      return c.json({ error: message }, status);
    }
  });

  // Attendance logs & justification updates
  app.get('/api/attendance/logs', requireAuth, async (c) => {
    try {
      const rawClassId = c.req.query('classId');
      const classId = rawClassId ? Number(rawClassId) : undefined;
      const date = c.req.query('date') || undefined;
      const status = c.req.query('status') || undefined;
      const search = c.req.query('search') || undefined;

      const logs = await getAttendanceLogs(
        { classId, date, status, search },
        c.get('account')
      );
      return c.json({ logs });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر جلب سجل الغيابات' },
        500
      );
    }
  });

  app.patch(
    '/api/attendance/records/:id',
    requireAuth,
    requireAdmin,
    async (c) => {
      try {
        const recordId = Number(c.req.param('id'));
        if (!Number.isInteger(recordId) || recordId <= 0) {
          return c.json({ error: 'معرّف السجل غير صالح.' }, 400);
        }
        const body = await c.req.json().catch(() => ({}));
        const updated = await updateAttendanceRecordEntry(
          recordId,
          body || {},
          c.get('account')
        );
        if (!updated) {
          return c.json(
            { error: 'السجل غير موجود أو التبرير متاح للإدارة فقط.' },
            404
          );
        }
        return c.json({ record: updated });
      } catch (error: any) {
        return c.json({ error: error.message || 'تعذر تحديث السجل' }, 500);
      }
    }
  );

  // Analytics
  app.get('/api/analytics', requireAuth, async (c) => {
    try {
      const todayDate = String(
        c.req.query('date') || new Date().toISOString().slice(0, 10)
      );
      const analytics = await getAnalyticsSummary(c.get('account'), todayDate);
      return c.json(analytics);
    } catch (error: any) {
      return c.json({ error: error.message || 'تعذر جلب الإحصائيات' }, 500);
    }
  });

  // Threshold alert settings (Admin only)
  app.patch(
    '/api/settings/alert-threshold',
    requireAuth,
    requireAdmin,
    async (c) => {
      try {
        const body = await c.req.json().catch(() => ({}));
        const raw = Number(body?.threshold);
        if (!Number.isFinite(raw) || raw < 1 || raw > 30) {
          return c.json(
            { error: 'يجب أن تكون عتبة التنبيه رقماً صحيحاً بين 1 و 30.' },
            400
          );
        }
        const saved = await updateAbsenceAlertThreshold(raw);
        return c.json({ alertThreshold: saved });
      } catch (error: any) {
        return c.json(
          { error: error.message || 'تعذر تحديث عتبة التنبيه' },
          500
        );
      }
    }
  );

  // Student absence notices (3 / 10 / 25 / 32 days escalation tracking - Admin only)
  app.post('/api/absence-notices', requireAuth, requireAdmin, async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      const studentId = Number(body?.studentId);
      const stage = String(body?.stage || '');
      const absentDaysAtIssue =
        body?.absentDaysAtIssue !== undefined
          ? Number(body.absentDaysAtIssue)
          : 0;
      const notes = body?.notes ? String(body.notes) : '';

      if (!Number.isInteger(studentId) || studentId <= 0 || !stage) {
        return c.json(
          { error: 'يرجى تحديد التلميذ ومرحلة الإشعار.' },
          400
        );
      }

      const saved = await issueStudentAbsenceNotice(
        { studentId, stage, absentDaysAtIssue, notes },
        c.get('account')
      );
      if (!saved) {
        return c.json({ error: 'التلميذ غير موجود.' }, 404);
      }
      return c.json({ notice: saved }, 201);
    } catch (error: any) {
      const message = error?.message || 'تعذر توثيق الإشعار';
      const status = message.includes('غير صالحة') ? 400 : 500;
      return c.json({ error: message }, status);
    }
  });

  app.delete(
    '/api/absence-notices/:id',
    requireAuth,
    requireAdmin,
    async (c) => {
      try {
        const noticeId = Number(c.req.param('id'));
        if (!Number.isInteger(noticeId) || noticeId <= 0) {
          return c.json({ error: 'معرّف الإشعار غير صالح.' }, 400);
        }
        const deleted = await deleteStudentAbsenceNotice(noticeId);
        if (!deleted) {
          return c.json({ error: 'سجل الإشعار غير موجود.' }, 404);
        }
        return c.json({ success: true });
      } catch (error: any) {
        return c.json(
          { error: error.message || 'تعذر حذف سجل الإشعار' },
          500
        );
      }
    }
  );

  // Sample data seeding (Admin only)
  app.post('/api/seed-sample', requireAuth, requireAdmin, async (c) => {
    try {
      const result = await seedSampleSchoolData(c.get('account'));
      return c.json(result);
    } catch (error: any) {
      return c.json({ error: error.message || 'تعذر تعبئة البيانات' }, 500);
    }
  });

  // ── Weekly Teacher Schedules & Phone Time-Sync & Substitutions ───────────────

  // Admin: list all weekly schedules across teachers
  app.get('/api/schedules', requireAuth, requireAdmin, async (c) => {
    try {
      const schedules = await listAllWeeklySchedules();
      return c.json({ schedules });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر جلب التوقيت الأسبوعي.' },
        500
      );
    }
  });

  // Admin: get weekly schedule for a specific teacher
  app.get(
    '/api/teachers/:id/schedule',
    requireAuth,
    requireAdmin,
    async (c) => {
      try {
        const teacherId = Number(c.req.param('id'));
        if (!Number.isInteger(teacherId) || teacherId <= 0) {
          return c.json({ error: 'معرّف الأستاذ غير صالح.' }, 400);
        }
        const slots = await getTeacherWeeklySchedule(teacherId);
        return c.json({ slots });
      } catch (error: any) {
        return c.json(
          { error: error.message || 'تعذر جلب توقيت الأستاذ.' },
          500
        );
      }
    }
  );

  // Admin: upsert a slot in a teacher's weekly timetable
  app.put(
    '/api/teachers/:id/schedule',
    requireAuth,
    requireAdmin,
    async (c) => {
      try {
        const teacherId = Number(c.req.param('id'));
        if (!Number.isInteger(teacherId) || teacherId <= 0) {
          return c.json({ error: 'معرّف الأستاذ غير صالح.' }, 400);
        }
        const body = await c.req.json().catch(() => ({}));
        const classId = Number(body?.classId);
        const dayOfWeek = Number(body?.dayOfWeek);
        const period = String(body?.period || '').trim();
        const room = body?.room !== undefined ? String(body.room) : '';
        const subject = body?.subject !== undefined ? String(body.subject) : '';

        if (
          !Number.isInteger(classId) ||
          classId <= 0 ||
          !Number.isInteger(dayOfWeek) ||
          !period
        ) {
          return c.json(
            { error: 'يرجى تحديد اليوم والحصة الزمنية والقسم الدراسي.' },
            400
          );
        }

        const slot = await upsertTeacherScheduleSlot({
          teacherAccountId: teacherId,
          classId,
          dayOfWeek,
          period,
          room,
          subject,
        });
        return c.json({ slot }, 201);
      } catch (error: any) {
        const msg = error?.message || 'تعذر حفظ الحصة في التوقيت الأسبوعي.';
        const status =
          msg.includes('مبرمج مسبقاً') ||
          msg.includes('غير صالح') ||
          msg.includes('غير موجود')
            ? 400
            : 500;
        return c.json({ error: msg }, status);
      }
    }
  );

  // Admin: delete a slot from a teacher's weekly timetable
  app.delete(
    '/api/teachers/:id/schedule/:slotId',
    requireAuth,
    requireAdmin,
    async (c) => {
      try {
        const teacherId = Number(c.req.param('id'));
        const slotId = Number(c.req.param('slotId'));
        if (
          !Number.isInteger(teacherId) ||
          teacherId <= 0 ||
          !Number.isInteger(slotId) ||
          slotId <= 0
        ) {
          return c.json({ error: 'المعرّف غير صالح.' }, 400);
        }
        const deleted = await deleteTeacherScheduleSlot(teacherId, slotId);
        if (!deleted) {
          return c.json({ error: 'الحصة غير موجودة في التوقيت.' }, 404);
        }
        return c.json({ success: true });
      } catch (error: any) {
        return c.json(
          { error: error.message || 'تعذر حذف الحصة من التوقيت.' },
          500
        );
      }
    }
  );

  // Teacher (or Admin inspecting ?teacherId=): get own weekly schedule & active substitutions
  app.get('/api/teacher/schedule', requireAuth, async (c) => {
    try {
      const account = c.get('account');
      if (account.role !== 'teacher' && account.role !== 'admin') {
        return c.json(
          { error: 'التوقيت الأسبوعي مخصص للأساتذة والإدارة.' },
          403
        );
      }
      const requestedId = Number(c.req.query('teacherId'));
      const targetTeacherId =
        account.role === 'admin' && Number.isInteger(requestedId) && requestedId > 0
          ? requestedId
          : account.id;

      const [slots, substitutions] = await Promise.all([
        getTeacherWeeklySchedule(targetTeacherId),
        listSessionSubstitutions({ teacherId: targetTeacherId }),
      ]);
      return c.json({ slots, substitutions });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر جلب التوقيت الأسبوعي.' },
        500
      );
    }
  });

  // Teacher Phone Clock Match: match phone date/time -> current period, class & room (including substitutions)
  app.get('/api/teacher/active-slot', requireAuth, async (c) => {
    try {
      const account = c.get('account');
      if (account.role !== 'teacher' && account.role !== 'admin') {
        return c.json(
          { error: 'مطابقة التوقيت مخصصة لتطبيق الأساتذة والإدارة.' },
          403
        );
      }
      const requestedId = Number(c.req.query('teacherId'));
      const targetTeacherId =
        account.role === 'admin' && Number.isInteger(requestedId) && requestedId > 0
          ? requestedId
          : account.id;

      const dateParam = c.req.query('date') || undefined;
      const timeParam = c.req.query('time') || undefined;
      const result = await resolveTeacherActiveSlot(
        targetTeacherId,
        dateParam,
        timeParam
      );
      return c.json(result);
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر مطابقة التوقيت الحالي.' },
        500
      );
    }
  });

  // Class free slots & occupied slots for a given date (used for compensations)
  app.get('/api/schedule/free-slots', requireAuth, async (c) => {
    try {
      const account = c.get('account');
      if (
        account.role !== 'admin' &&
        account.role !== 'teacher' &&
        account.role !== 'supervisor'
      ) {
        return c.json({ error: 'غير مصرح.' }, 403);
      }
      const dateParam =
        c.req.query('date') || getAlgiersServerDateTime().date;
      const rawClassId = c.req.query('classId');
      const classId = rawClassId ? Number(rawClassId) : undefined;
      const data = await getClassFreeSlotsForDate(dateParam, classId);
      return c.json(data);
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر جلب حصص الفراغ.' },
        500
      );
    }
  });

  // List active/recorded session substitutions
  app.get('/api/substitutions', requireAuth, async (c) => {
    try {
      const account = c.get('account');
      if (account.role !== 'admin' && account.role !== 'teacher') {
        return c.json({ error: 'غير مصرح.' }, 403);
      }
      const date = c.req.query('date') || undefined;
      const rawClassId = c.req.query('classId');
      const classId = rawClassId ? Number(rawClassId) : undefined;
      const rawTeacherId = c.req.query('teacherId');
      const teacherId =
        account.role === 'admin'
          ? rawTeacherId
            ? Number(rawTeacherId)
            : undefined
          : account.id;

      const substitutions = await listSessionSubstitutions({
        teacherId,
        date,
        classId,
      });
      return c.json({ substitutions });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر جلب سجل تعويض الحصص.' },
        500
      );
    }
  });

  // Create session substitution / compensation (absent teacher OR class free slot)
  app.post('/api/substitutions', requireAuth, async (c) => {
    try {
      const account = c.get('account');
      if (account.role !== 'admin' && account.role !== 'teacher') {
        return c.json(
          { error: 'تعويض الحصص متاح للأساتذة والإدارة فقط.' },
          403
        );
      }
      const body = await c.req.json().catch(() => ({}));
      const substituteTeacherId =
        account.role === 'admin' && body?.substituteTeacherId
          ? Number(body.substituteTeacherId)
          : account.id;
      const classId = Number(body?.classId);
      const date = String(body?.date || '').trim();
      const period = String(body?.period || '').trim();
      const reasonType =
        body?.reasonType === 'absent_teacher' ? 'absent_teacher' : 'free_slot';

      if (
        !Number.isInteger(substituteTeacherId) ||
        substituteTeacherId <= 0 ||
        !Number.isInteger(classId) ||
        classId <= 0 ||
        !date ||
        !period
      ) {
        return c.json(
          { error: 'يرجى تحديد الأستاذ والقسم والتاريخ والحصة الزمنية.' },
          400
        );
      }

      const created = await createSessionSubstitution(
        {
          substituteTeacherId,
          classId,
          date,
          period,
          room: body?.room !== undefined ? String(body.room) : '',
          subject: body?.subject !== undefined ? String(body.subject) : '',
          reasonType,
          absentTeacherId: body?.absentTeacherId
            ? Number(body.absentTeacherId)
            : null,
          absentTeacherName: body?.absentTeacherName
            ? String(body.absentTeacherName)
            : '',
          originalDate: body?.originalDate ? String(body.originalDate) : '',
          originalPeriod: body?.originalPeriod
            ? String(body.originalPeriod)
            : '',
          notes: body?.notes ? String(body.notes) : '',
        },
        account
      );
      return c.json({ substitution: created }, 201);
    } catch (error: any) {
      const msg = error?.message || 'تعذر تسجيل تعويض الحصة.';
      const status =
        msg.includes('عطلة') ||
        msg.includes('غير صالح') ||
        msg.includes('غير موجود') ||
        msg.includes('مسبقاً') ||
        msg.includes('حصة فراغ') ||
        msg.includes('الأستاذ الغائب')
          ? 400
          : 500;
      return c.json({ error: msg }, status);
    }
  });

  // Delete / cancel session substitution (Admin or owning Teacher)
  app.delete('/api/substitutions/:id', requireAuth, async (c) => {
    try {
      const account = c.get('account');
      if (account.role !== 'admin' && account.role !== 'teacher') {
        return c.json({ error: 'غير مصرح.' }, 403);
      }
      const substitutionId = Number(c.req.param('id'));
      if (!Number.isInteger(substitutionId) || substitutionId <= 0) {
        return c.json({ error: 'معرّف التعويض غير صالح.' }, 400);
      }
      const outcome = await deleteSessionSubstitution(substitutionId, account);
      if (outcome === 'not_found') {
        return c.json({ error: 'التعويض غير موجود.' }, 404);
      }
      if (outcome === 'forbidden') {
        return c.json({ error: 'غير مصرح بإلغاء هذا التعويض.' }, 403);
      }
      return c.json({ success: true });
    } catch (error: any) {
      return c.json(
        { error: error.message || 'تعذر إلغاء تعويض الحصة.' },
        500
      );
    }
  });

  return app;
}
