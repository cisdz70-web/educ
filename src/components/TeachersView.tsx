import { useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Edit3,
  KeyRound,
  Plus,
  Smartphone,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type { ClassItem, TeacherAccountItem } from '../types.ts';
import { apiRequest, getApiBaseUrl, MIDDLE_SCHOOL_SUBJECTS } from '../lib/api.ts';

interface TeachersViewProps {
  teachers: TeacherAccountItem[];
  classes: ClassItem[];
  onRefreshTeachers: () => Promise<void>;
}

export function TeachersView({
  teachers,
  classes,
  onRefreshTeachers,
}: TeachersViewProps) {
  const [showModal, setShowModal] = useState(false);
  const [editingTeacher, setEditingTeacher] =
    useState<TeacherAccountItem | null>(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [subject, setSubject] = useState('');
  const [assignedClassIds, setAssignedClassIds] = useState<number[]>([]);
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showApiModal, setShowApiModal] = useState(false);
  const [copiedBaseUrl, setCopiedBaseUrl] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const openCreateModal = () => {
    setEditingTeacher(null);
    setFullName('');
    setUsername('');
    setSubject('');
    setAssignedClassIds([]);
    setPassword('');
    setIsActive(true);
    setError(null);
    setShowModal(true);
  };

  const openEditModal = (t: TeacherAccountItem) => {
    setEditingTeacher(t);
    setFullName(t.fullName);
    setUsername(t.username);
    setSubject(t.subject);
    setAssignedClassIds(t.assignedClassIds || []);
    setPassword('');
    setIsActive(t.isActive);
    setError(null);
    setShowModal(true);
  };

  const toggleAssignedClass = (classId: number) => {
    setAssignedClassIds((prev) =>
      prev.includes(classId)
        ? prev.filter((id) => id !== classId)
        : [...prev, classId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editingTeacher) {
        await apiRequest(`/api/teachers/${editingTeacher.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName,
            subject,
            isActive,
            assignedClassIds,
            ...(password.trim() ? { password: password.trim() } : {}),
          }),
        });
      } else {
        await apiRequest('/api/teachers', {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            username,
            subject,
            password,
            assignedClassIds,
          }),
        });
      }
      setShowModal(false);
      await onRefreshTeachers();
    } catch (err: any) {
      setError(err.message || 'تعذر حفظ حساب الأستاذ.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (teacherId: number) => {
    setError(null);
    try {
      await apiRequest(`/api/teachers/${teacherId}`, { method: 'DELETE' });
      await onRefreshTeachers();
    } catch (err: any) {
      setError(err.message || 'تعذر حذف حساب الأستاذ.');
    }
  };

  const resolvedApiBaseUrl = getApiBaseUrl() || window.location.origin;

  const buildAiStudioIntegrationSpec = () => {
    const baseUrl = resolvedApiBaseUrl;
    return [
      `اربط تطبيق الأساتذة بهذا الخادم المركزي لقاعدة البيانات:`,
      `Base URL: ${baseUrl}`,
      ``,
      `1) تسجيل دخول الأستاذ:`,
      `POST ${baseUrl}/api/auth/login`,
      `Body JSON: { "username": "...", "password": "..." }`,
      `Response: { "token": "...", "account": { "id", "username", "fullName", "role", "subject" } }`,
      `أرسل التوكن في كل الطلبات التالية داخل الهيدر: Authorization: Bearer <token>`,
      ``,
      `2) جلب الأقسام المسندة للأستاذ:`,
      `GET ${baseUrl}/api/classes -> { "classes": [{ "id", "name", "gradeLevel", "subject", "room", "studentCount" }] }`,
      ``,
      `3) جلب تلاميذ الحصة وحالاتهم (تظهر نتيجة التبرير المعتمدة من لوحة التحكم في status: "excused" و justification و isJustified):`,
      `GET ${baseUrl}/api/attendance/session?classId=<id>&date=YYYY-MM-DD&period=08:00%20-%2009:00`,
      `Response: { "session": ..., "roster": [{ "student": { "id", "fullName", "studentCode" }, "status": "present|absent|late|excused", "justification": "", "isJustified": false }] }`,
      ``,
      `4) إرسال وحفظ ورقة الغياب (يحدد الأستاذ الغائب absent أو المتأخر late فقط؛ كل تلميذ غير محدد يُسجّل تلقائياً كحاضر present، بينما التبرير يتم من لوحة التحكم):`,
      `POST ${baseUrl}/api/attendance/session`,
      `Body JSON: { "classId": 1, "date": "YYYY-MM-DD", "period": "08:00 - 09:00", "subject": "...", "notes": "", "entries": [{ "studentId": 1, "status": "absent" }, { "studentId": 2, "status": "late" }] }`,
      ``,
      `5) جلب سجل الغيابات والتبريرات المعتمدة لأقسام الأستاذ:`,
      `GET ${baseUrl}/api/attendance/logs`,
    ].join('\n');
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              حسابات الأساتذة وإسناد الأقسام
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              أنشئ حساباً لكل أستاذ وأسند له أقسامه من هنا لتظهر له تلقائياً في
              تطبيق الأساتذة المستقل المرتبط بهذه المنصة.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowApiModal(true)}
            className="px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>ربط تطبيق الأساتذة (API)</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة أستاذ</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {/* Teachers Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">الاسم الكامل</th>
                <th className="py-3 px-4">اسم المستخدم</th>
                <th className="py-3 px-4">المادة</th>
                <th className="py-3 px-4">الأقسام المسندة</th>
                <th className="py-3 px-4">الحالة</th>
                <th className="py-3 px-4 text-left">إدارة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {teachers.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-12 text-center text-sm text-slate-500"
                  >
                    <div className="space-y-2">
                      <p>لا توجد حسابات أساتذة مسجلة بعد.</p>
                      <button
                        type="button"
                        onClick={openCreateModal}
                        className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                      >
                        إنشاء أول حساب أستاذ الآن
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                teachers.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/80">
                    <td className="py-3.5 px-4 font-semibold text-slate-900">
                      {t.fullName}
                    </td>
                    <td
                      className="py-3.5 px-4 text-xs font-mono-num text-slate-600 text-right"
                      dir="ltr"
                    >
                      {t.username}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      {t.subject || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {t.assignedClassNames.length > 0
                        ? t.assignedClassNames.join(' · ')
                        : 'لم تُسند أقسام بعد'}
                    </td>
                    <td className="py-3.5 px-4">
                      {t.isActive ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 whitespace-nowrap">
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>مفعّل</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 whitespace-nowrap">
                          <UserX className="w-3.5 h-3.5" />
                          <span>موقوف</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-left">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(t)}
                          className="p-2 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-lg cursor-pointer"
                          title="تعديل الحساب أو تغيير كلمة المرور"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(t.id)}
                          className="p-2 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                          title="حذف الحساب"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Teacher Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-teal-700" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  {editingTeacher
                    ? `تعديل حساب ${editingTeacher.fullName}`
                    : 'إنشاء حساب أستاذ جديد'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  الاسم الكامل للأستاذ
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="مثال: الأستاذ خالد منصوري"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>

              {!editingTeacher && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    اسم المستخدم للدخول (بالإنجليزية بدون مسافات)
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="khaled"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700 text-left"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="teacher-subject-select"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  المادة الدراسية (مواد الطور المتوسط)
                </label>
                <select
                  id="teacher-subject-select"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                >
                  <option value="">— اختر المادة الدراسية —</option>
                  {subject && !MIDDLE_SCHOOL_SUBJECTS.includes(subject) && (
                    <option value={subject}>{subject}</option>
                  )}
                  {MIDDLE_SCHOOL_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    إسناد الأقسام للأستاذ ({assignedClassIds.length} محدد)
                  </label>
                  {classes.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setAssignedClassIds(
                          assignedClassIds.length === classes.length
                            ? []
                            : classes.map((c) => c.id)
                        )
                      }
                      className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                    >
                      {assignedClassIds.length === classes.length
                        ? 'إلغاء تحديد الكل'
                        : 'تحديد جميع الأقسام'}
                    </button>
                  )}
                </div>

                {classes.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                    لا توجد أقسام مسجلة بعد. أضف الأقسام من تبويب «الأقسام والتلاميذ»
                    ثم أسندها للأستاذ هنا.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 p-1">
                    {classes.map((cls) => {
                      const checked = assignedClassIds.includes(cls.id);
                      return (
                        <label
                          key={cls.id}
                          className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'bg-teal-50/80 border-teal-700 text-teal-900'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAssignedClass(cls.id)}
                            className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold truncate">
                              {cls.name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {cls.gradeLevel}
                              {cls.room ? ` · ${cls.room}` : ''}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {editingTeacher
                    ? 'كلمة مرور جديدة (اتركها فارغة للإبقاء على الحالية)'
                    : 'كلمة المرور'}
                </label>
                <input
                  type="password"
                  required={!editingTeacher}
                  minLength={4}
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700 text-left"
                />
              </div>

              {editingTeacher && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>الحساب مفعّل ويمكن للأستاذ تسجيل الدخول</span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'جاري الحفظ...' : 'حفظ الحساب'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* External Mobile App API Connection Modal */}
      {showApiModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-teal-700" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  ربط تطبيق هاتف خارجي بقاعدة البيانات
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowApiModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              لربط تطبيق الأساتذة في مشروعك الآخر داخل AI Studio بهذه المنصة
              وقاعدة البيانات، انسخ مواصفات الـ API التالية واستخدمها في مشروع
              التطبيق (تُرسل الجلسة في{' '}
              <span dir="ltr" className="font-mono-num">
                Authorization: Bearer &lt;token&gt;
              </span>
              ):
            </p>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                الرابط الأساسي للخادم (Base URL)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  dir="ltr"
                  value={resolvedApiBaseUrl}
                  className="flex-1 px-3 py-2 text-xs font-mono-num bg-slate-50 border border-slate-200 rounded-lg text-left"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(resolvedApiBaseUrl);
                      setCopiedBaseUrl(true);
                      setTimeout(() => setCopiedBaseUrl(false), 2000);
                    } catch {
                      // ignore
                    }
                  }}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {copiedBaseUrl ? 'تم النسخ' : 'نسخ'}
                </button>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs font-mono-num" dir="ltr">
              <div className="flex items-center justify-between gap-2">
                <span className="text-teal-700 font-semibold">POST /api/auth/login</span>
                <span className="text-slate-500 font-sans" dir="rtl">تسجيل دخول الأستاذ والحصول على token</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-800 font-semibold">GET /api/classes</span>
                <span className="text-slate-500 font-sans" dir="rtl">جلب الأقسام المسندة للأستاذ</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-800 font-semibold">GET /api/attendance/session</span>
                <span className="text-slate-500 font-sans" dir="rtl">جلب قائمة تلاميذ الحصة</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-teal-700 font-semibold">POST /api/attendance/session</span>
                <span className="text-slate-500 font-sans" dir="rtl">إرسال وحفظ الغيابات في القاعدة</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-800 font-semibold">GET /api/attendance/logs</span>
                <span className="text-slate-500 font-sans" dir="rtl">جلب سجل الغيابات</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      buildAiStudioIntegrationSpec()
                    );
                    setCopiedPrompt(true);
                    setTimeout(() => setCopiedPrompt(false), 2500);
                  } catch {
                    // ignore
                  }
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer flex items-center gap-1.5"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>تم نسخ مواصفات الربط كاملة</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ مواصفات الربط لمشروع AI Studio</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowApiModal(false)}
                className="px-5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
