import http from 'http';
import express from 'express';
import * as dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  clearSessionCookie,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  AuthRequest,
} from './src/middleware/auth.ts';
import { signSessionToken } from './src/lib/auth-crypto.ts';
import { ensureNeonSchemaReady } from './src/db/bootstrap-schema.ts';
import {
  authenticateWithCredentials,
  bootstrapAdminAccount,
  createTeacherAccount,
  deleteTeacherAccount,
  getAuthBootstrapStatus,
  listTeacherAccounts,
  updateTeacherAccount,
} from './src/db/accounts.ts';
import {
  addStudentsToClass,
  createClassRecord,
  deleteClassRecord,
  deleteStudentRecord,
  getAnalyticsSummary,
  getAttendanceLogs,
  getAttendanceSessionRoster,
  getAuthorizedClasses,
  getClassStudentsWithStats,
  seedSampleSchoolData,
  submitAttendanceSession,
  updateAbsenceAlertThreshold,
  updateAttendanceRecordEntry,
  updateClassRecord,
} from './src/db/queries.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '1mb' }));

// Enable CORS on /api/* so external mobile apps (Android/iOS/Flutter/Expo) can sync with the database
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET, POST, PATCH, DELETE, OPTIONS'
  );
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api', async (_req, res, next) => {
  try {
    await ensureNeonSchemaReady();
    next();
  } catch (error) {
    console.error('Failed to prepare Neon database schema:', error);
    res.status(503).json({
      error: 'تعذر تهيئة الاتصال بقاعدة بيانات Neon، يرجى التحقق من الإعدادات.',
    });
  }
});

// Public auth status & login / first-run admin bootstrap
app.get('/api/auth/status', async (_req, res) => {
  try {
    const status = await getAuthBootstrapStatus();
    res.json(status);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'تعذر التحقق من الحالة' });
  }
});

app.post('/api/auth/setup-admin', async (req, res) => {
  try {
    const { username, fullName, password } = req.body || {};
    if (!username || !fullName || !password) {
      res
        .status(400)
        .json({ error: 'يرجى إدخال اسم المستخدم والاسم الكامل وكلمة المرور.' });
      return;
    }
    const result = await bootstrapAdminAccount({
      username: String(username),
      fullName: String(fullName),
      password: String(password),
    });
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }
    const token = signSessionToken({
      accountId: result.account.id,
      username: result.account.username,
      role: result.account.role,
    });
    setSessionCookie(req, res, token);
    res.status(201).json({ token, account: result.account });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'تعذر إنشاء الحساب' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) {
      res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' });
      return;
    }
    const account = await authenticateWithCredentials(
      String(username),
      String(password)
    );
    if (!account) {
      res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
      return;
    }
    const token = signSessionToken({
      accountId: account.id,
      username: account.username,
      role: account.role,
    });
    setSessionCookie(req, res, token);
    res.json({ token, account });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'تعذر تسجيل الدخول' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ success: true });
});

app.get('/api/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ account: req.account });
});

// Teacher Accounts Management (Admin only)
app.get('/api/teachers', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const teachers = await listTeacherAccounts();
    res.json({ teachers });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'تعذر جلب حسابات الأساتذة' });
  }
});

app.post('/api/teachers', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { username, fullName, subject, password } = req.body || {};
    if (!username || !fullName || !password) {
      res.status(400).json({
        error: 'يرجى إدخال اسم المستخدم والاسم الكامل وكلمة المرور للأستاذ.',
      });
      return;
    }
    const result = await createTeacherAccount({
      username: String(username),
      fullName: String(fullName),
      subject: subject ? String(subject) : '',
      password: String(password),
    });
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ teacher: result.account });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'تعذر إنشاء حساب الأستاذ' });
  }
});

app.patch(
  '/api/teachers/:id',
  requireAuth,
  requireAdmin,
  async (req, res) => {
    try {
      const teacherId = Number(req.params.id);
      if (!Number.isInteger(teacherId) || teacherId <= 0) {
        res.status(400).json({ error: 'معرّف الأستاذ غير صالح.' });
        return;
      }
      const updated = await updateTeacherAccount(teacherId, req.body || {});
      if (!updated) {
        res.status(404).json({ error: 'حساب الأستاذ غير موجود.' });
        return;
      }
      res.json({ teacher: updated });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر تحديث حساب الأستاذ' });
    }
  }
);

app.delete(
  '/api/teachers/:id',
  requireAuth,
  requireAdmin,
  async (req, res) => {
    try {
      const teacherId = Number(req.params.id);
      if (!Number.isInteger(teacherId) || teacherId <= 0) {
        res.status(400).json({ error: 'معرّف الأستاذ غير صالح.' });
        return;
      }
      const deleted = await deleteTeacherAccount(teacherId);
      if (!deleted) {
        res.status(404).json({ error: 'حساب الأستاذ غير موجود.' });
        return;
      }
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر حذف حساب الأستاذ' });
    }
  }
);

// Classes
app.get('/api/classes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await getAuthorizedClasses(req.account!);
    res.json({ classes: data });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'حدث خطأ في الخادم' });
  }
});

app.post(
  '/api/classes',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const { name, gradeLevel, subject, room, teacherAccountId, teacherName } =
        req.body || {};
      if (!name || !gradeLevel || !subject) {
        res.status(400).json({ error: 'يرجى إدخال اسم القسم والمستوى والمادة.' });
        return;
      }
      const created = await createClassRecord({
        name: String(name),
        gradeLevel: String(gradeLevel),
        subject: String(subject),
        room: room ? String(room) : '',
        teacherAccountId:
          teacherAccountId !== undefined && teacherAccountId !== null && teacherAccountId !== ''
            ? Number(teacherAccountId)
            : null,
        teacherName: teacherName ? String(teacherName) : '',
      });
      res.status(201).json({ classItem: created });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر إنشاء القسم' });
    }
  }
);

app.patch(
  '/api/classes/:id',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const classId = Number(req.params.id);
      if (!Number.isInteger(classId) || classId <= 0) {
        res.status(400).json({ error: 'معرّف القسم غير صالح.' });
        return;
      }
      const body = req.body || {};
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
        res.status(404).json({ error: 'القسم غير موجود.' });
        return;
      }
      res.json({ classItem: updated });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر تحديث القسم' });
    }
  }
);

app.delete(
  '/api/classes/:id',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const classId = Number(req.params.id);
      if (!Number.isInteger(classId) || classId <= 0) {
        res.status(400).json({ error: 'معرّف القسم غير صالح.' });
        return;
      }
      const deleted = await deleteClassRecord(classId);
      if (!deleted) {
        res.status(404).json({ error: 'القسم غير موجود.' });
        return;
      }
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر حذف القسم' });
    }
  }
);

// Students
app.get(
  '/api/classes/:id/students',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const classId = Number(req.params.id);
      if (!Number.isInteger(classId) || classId <= 0) {
        res.status(400).json({ error: 'معرّف القسم غير صالح.' });
        return;
      }
      const result = await getClassStudentsWithStats(classId, req.account!);
      if (!result) {
        res.status(403).json({ error: 'غير مصرح بالوصول إلى هذا القسم.' });
        return;
      }
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر جلب التلاميذ' });
    }
  }
);

app.post(
  '/api/classes/:id/students',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const classId = Number(req.params.id);
      if (!Number.isInteger(classId) || classId <= 0) {
        res.status(400).json({ error: 'معرّف القسم غير صالح.' });
        return;
      }
      const items = Array.isArray(req.body?.students)
        ? req.body.students
        : [req.body];
      if (!items.length || !items[0]?.fullName) {
        res.status(400).json({ error: 'يرجى إدخال اسم التلميذ.' });
        return;
      }
      const created = await addStudentsToClass(classId, items);
      if (!created) {
        res.status(404).json({ error: 'القسم غير موجود.' });
        return;
      }
      res.status(201).json({ students: created });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر إضافة التلاميذ' });
    }
  }
);

app.delete(
  '/api/students/:id',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const studentId = Number(req.params.id);
      if (!Number.isInteger(studentId) || studentId <= 0) {
        res.status(400).json({ error: 'معرّف التلميذ غير صالح.' });
        return;
      }
      const deleted = await deleteStudentRecord(studentId);
      if (!deleted) {
        res.status(404).json({ error: 'التلميذ غير موجود.' });
        return;
      }
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر حذف التلميذ' });
    }
  }
);

// Attendance roll-call session
app.get(
  '/api/attendance/session',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const classId = Number(req.query.classId);
      const date = String(
        req.query.date || new Date().toISOString().slice(0, 10)
      );
      const period = String(req.query.period || '08:00 - 09:00');
      if (!Number.isInteger(classId) || classId <= 0) {
        res.status(400).json({ error: 'يرجى اختيار القسم.' });
        return;
      }
      const data = await getAttendanceSessionRoster(
        classId,
        date,
        period,
        req.account!
      );
      if (!data) {
        res.status(403).json({ error: 'غير مصرح بالوصول إلى هذا القسم.' });
        return;
      }
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر جلب الحصة' });
    }
  }
);

app.post(
  '/api/attendance/session',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const { classId, date, period, subject, notes, entries } = req.body || {};
      const parsedClassId = Number(classId);
      if (
        !Number.isInteger(parsedClassId) ||
        parsedClassId <= 0 ||
        !date ||
        !period ||
        !Array.isArray(entries)
      ) {
        res.status(400).json({ error: 'بيانات ورقة الغياب غير مكتملة.' });
        return;
      }
      const result = await submitAttendanceSession(
        {
          classId: parsedClassId,
          date: String(date),
          period: String(period),
          subject: subject ? String(subject) : undefined,
          notes: notes ? String(notes) : '',
          entries,
        },
        req.account!
      );
      if (!result) {
        res.status(403).json({ error: 'غير مصرح بتسجيل الغياب لهذا القسم.' });
        return;
      }
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر حفظ ورقة الغياب' });
    }
  }
);

// Attendance logs & justification updates
app.get('/api/attendance/logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const classId = req.query.classId ? Number(req.query.classId) : undefined;
    const date = req.query.date ? String(req.query.date) : undefined;
    const status = req.query.status ? String(req.query.status) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;

    const logs = await getAttendanceLogs(
      { classId, date, status, search },
      req.account!
    );
    res.json({ logs });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'تعذر جلب سجل الغيابات' });
  }
});

app.patch(
  '/api/attendance/records/:id',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const recordId = Number(req.params.id);
      if (!Number.isInteger(recordId) || recordId <= 0) {
        res.status(400).json({ error: 'معرّف السجل غير صالح.' });
        return;
      }
      const updated = await updateAttendanceRecordEntry(
        recordId,
        req.body || {},
        req.account!
      );
      if (!updated) {
        res.status(403).json({ error: 'غير مصرح بتعديل هذا السجل.' });
        return;
      }
      res.json({ record: updated });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر تحديث السجل' });
    }
  }
);

// Analytics
app.get('/api/analytics', requireAuth, async (req: AuthRequest, res) => {
  try {
    const todayDate = String(
      req.query.date || new Date().toISOString().slice(0, 10)
    );
    const analytics = await getAnalyticsSummary(req.account!, todayDate);
    res.json(analytics);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'تعذر جلب الإحصائيات' });
  }
});

// Threshold alert settings (Admin only)
app.patch(
  '/api/settings/alert-threshold',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const raw = Number(req.body?.threshold);
      if (!Number.isFinite(raw) || raw < 1 || raw > 30) {
        res.status(400).json({
          error: 'يجب أن تكون عتبة التنبيه رقماً صحيحاً بين 1 و 30.',
        });
        return;
      }
      const saved = await updateAbsenceAlertThreshold(raw);
      res.json({ alertThreshold: saved });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر تحديث عتبة التنبيه' });
    }
  }
);

// Sample data seeding (Admin only)
app.post(
  '/api/seed-sample',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const result = await seedSampleSchoolData(req.account!);
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'تعذر تعبئة البيانات' });
    }
  }
);

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
