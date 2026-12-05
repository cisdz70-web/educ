import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Code2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileCheck2,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AccountProfile,
  AttendanceSessionInfo,
  AttendanceStatus,
  ClassItem,
  DutySessionItem,
  RosterEntry,
  StaffTeacherOption,
  SupervisorAccountItem,
} from '../types.ts';
import {
  apiRequest,
  formatArabicDate,
  getApiBaseUrl,
  getDefaultSchoolDate,
  isWeekendDate,
  MIDDLE_SCHOOL_GRADES,
  MIDDLE_SCHOOL_SUBJECTS,
  PERIOD_OPTIONS,
  STATUS_LABELS,
} from '../lib/api.ts';

interface SupervisorDutyViewProps {
  account: AccountProfile;
  classes: ClassItem[];
  teachers: StaffTeacherOption[];
  supervisors?: SupervisorAccountItem[];
  onDataUpdated: () => Promise<void>;
}

const STATUS_BUTTONS: Array<{
  id: 'absent' | 'late';
  label: string;
  activeClass: string;
}> = [
  {
    id: 'absent',
    label: 'غائب',
    activeClass: 'bg-rose-700 text-white border-rose-700 shadow-xs',
  },
  {
    id: 'late',
    label: 'متأخر',
    activeClass: 'bg-amber-600 text-white border-amber-600 shadow-xs',
  },
];

export function SupervisorDutyView({
  account,
  classes,
  teachers,
  supervisors = [],
  onDataUpdated,
}: SupervisorDutyViewProps) {
  const isAdmin = account.role === 'admin';
  const [subTab, setSubTab] = useState<'incoming' | 'accounts' | 'record'>(
    isAdmin ? 'incoming' : 'record'
  );

  // Duty Session Form State
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const filteredClasses = useMemo(
    () =>
      gradeFilter === 'all'
        ? classes
        : classes.filter((c) => c.gradeLevel === gradeFilter),
    [classes, gradeFilter]
  );

  const [selectedClassId, setSelectedClassId] = useState<number | null>(
    classes[0]?.id ?? null
  );
  const [date, setDate] = useState<string>(() => getDefaultSchoolDate());
  const [period, setPeriod] = useState<string>(PERIOD_OPTIONS[0]);
  const [absentTeacherName, setAbsentTeacherName] = useState<string>('');
  const [subject, setSubject] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Roster State
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [existingSession, setExistingSession] =
    useState<AttendanceSessionInfo | null>(null);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [savingSession, setSavingSession] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionSuccess, setSessionSuccess] = useState<string | null>(null);

  // Incoming Duty Sessions Log State
  const [dutySessions, setDutySessions] = useState<DutySessionItem[]>([]);
  const [loadingDutySessions, setLoadingDutySessions] = useState(false);
  const [dutySearch, setDutySearch] = useState('');
  const [dutyDateFilter, setDutyDateFilter] = useState('');

  // Supervisor Account Management & API Modal State (Admin only)
  const [showSupModal, setShowSupModal] = useState(false);
  const [editingSupervisor, setEditingSupervisor] =
    useState<SupervisorAccountItem | null>(null);
  const [supFullName, setSupFullName] = useState('');
  const [supUsername, setSupUsername] = useState('');
  const [supRoleTitle, setSupRoleTitle] = useState('مشرف تربية');
  const [supPassword, setSupPassword] = useState('');
  const [showSupPassword, setShowSupPassword] = useState(false);
  const [supIsActive, setSupIsActive] = useState(true);
  const [savingSup, setSavingSup] = useState(false);
  const [supError, setSupError] = useState<string | null>(null);
  const [confirmDeleteSupId, setConfirmDeleteSupId] = useState<number | null>(
    null
  );

  const [showApiModal, setShowApiModal] = useState(false);
  const [copiedBaseUrl, setCopiedBaseUrl] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    if (
      filteredClasses.length > 0 &&
      !filteredClasses.some((c) => c.id === selectedClassId)
    ) {
      setSelectedClassId(filteredClasses[0].id);
    } else if (filteredClasses.length === 0) {
      setSelectedClassId(null);
      setRoster([]);
      setExistingSession(null);
    }
  }, [filteredClasses, selectedClassId]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId]
  );

  useEffect(() => {
    if (selectedClass) {
      setSubject(selectedClass.subject || '');
    }
  }, [selectedClassId, selectedClass?.subject]);

  const loadDutySessions = useCallback(
    async (searchValue?: string, dateValue?: string) => {
      setLoadingDutySessions(true);
      try {
        const params = new URLSearchParams();
        if (searchValue && searchValue.trim()) {
          params.set('search', searchValue.trim());
        }
        if (dateValue && dateValue.trim()) {
          params.set('date', dateValue.trim());
        }
        const res = await apiRequest<{ sessions: DutySessionItem[] }>(
          `/api/duty-sessions${params.toString() ? `?${params.toString()}` : ''}`
        );
        setDutySessions(res.sessions);
      } catch (err: any) {
        setSessionError(err.message || 'تعذر تحميل سجل حصص المداومة.');
      } finally {
        setLoadingDutySessions(false);
      }
    },
    []
  );

  const loadRoster = useCallback(
    async (clsId: number, targetDate: string, targetPeriod: string) => {
      setLoadingRoster(true);
      setSessionError(null);
      setSessionSuccess(null);
      try {
        const params = new URLSearchParams({
          classId: String(clsId),
          date: targetDate,
          period: targetPeriod,
        });
        const res = await apiRequest<{
          classItem: ClassItem;
          session: AttendanceSessionInfo | null;
          roster: RosterEntry[];
        }>(`/api/attendance/session?${params.toString()}`);

        setRoster(res.roster);
        setExistingSession(res.session);

        if (res.session) {
          if (res.session.subject) {
            setSubject(res.session.subject);
          }
          if (res.session.isDutyCover && res.session.absentTeacherName) {
            setAbsentTeacherName(res.session.absentTeacherName);
          }
          setNotes(res.session.notes || '');
        } else {
          setNotes('');
        }
      } catch (err: any) {
        setSessionError(err.message || 'تعذر جلب قائمة تلاميذ القسم.');
      } finally {
        setLoadingRoster(false);
      }
    },
    []
  );

  useEffect(() => {
    if (selectedClassId && date && period) {
      loadRoster(selectedClassId, date, period);
    }
  }, [selectedClassId, date, period, loadRoster]);

  useEffect(() => {
    loadDutySessions(dutySearch, dutyDateFilter);
  }, [dutyDateFilter, loadDutySessions]);

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let excused = 0;
    for (const item of roster) {
      if (item.status === 'present') present += 1;
      else if (item.status === 'absent') absent += 1;
      else if (item.status === 'late') late += 1;
      else if (item.status === 'excused') excused += 1;
    }
    return { total: roster.length, present, absent, late, excused };
  }, [roster]);

  const updateStudentStatus = (
    studentId: number,
    targetStatus: 'absent' | 'late'
  ) => {
    setSessionSuccess(null);
    setRoster((prev) =>
      prev.map((entry) => {
        if (entry.student.id !== studentId) return entry;
        if (entry.status === 'excused') return entry;
        const nextStatus: AttendanceStatus =
          entry.status === targetStatus ? 'present' : targetStatus;
        return {
          ...entry,
          status: nextStatus,
          justification: nextStatus === 'present' ? '' : entry.justification,
        };
      })
    );
  };

  const markAllPresent = () => {
    setSessionSuccess(null);
    setRoster((prev) =>
      prev.map((entry) =>
        entry.status === 'excused'
          ? entry
          : { ...entry, status: 'present', justification: '' }
      )
    );
  };

  const handleSaveDutySession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) {
      setSessionError('يرجى اختيار القسم الدراسي أولاً.');
      return;
    }
    if (absentTeacherName.trim().length < 2) {
      setSessionError('يرجى كتابة اسم الأستاذ الغائب قبل حفظ ورقة المداومة.');
      return;
    }
    if (roster.length === 0) {
      setSessionError('لا يوجد تلاميذ مسجلون في هذا القسم.');
      return;
    }

    setSavingSession(true);
    setSessionError(null);
    setSessionSuccess(null);
    try {
      await apiRequest('/api/attendance/session', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          date,
          period,
          subject: subject.trim() || selectedClass?.subject || '',
          notes: notes.trim(),
          isDutyCover: true,
          absentTeacherName: absentTeacherName.trim(),
          entries: roster
            .filter((entry) => entry.status !== 'present')
            .map((entry) => ({
              studentId: entry.student.id,
              status: entry.status,
              justification:
                entry.status === 'excused' ? entry.justification : '',
            })),
        }),
      });

      setSessionSuccess(
        `تم حفظ ورقة المداومة لقسم ${selectedClass?.name || ''} (عن الأستاذ الغائب: ${absentTeacherName.trim()}) بنجاح.`
      );
      await Promise.all([
        loadRoster(selectedClassId, date, period),
        loadDutySessions(dutySearch, dutyDateFilter),
        onDataUpdated(),
      ]);
    } catch (err: any) {
      setSessionError(err.message || 'تعذر حفظ ورقة المداومة.');
    } finally {
      setSavingSession(false);
    }
  };

  const handleLoadSessionIntoEditor = (item: DutySessionItem) => {
    setGradeFilter('all');
    setSelectedClassId(item.classId);
    setDate(item.date);
    setPeriod(item.period);
    setAbsentTeacherName(item.absentTeacherName);
    setSubject(item.subject);
    setNotes(item.notes || '');
    setSubTab('record');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Supervisor Accounts CRUD (Admin Only)
  const openCreateSupModal = () => {
    setEditingSupervisor(null);
    setSupFullName('');
    setSupUsername('');
    setSupRoleTitle('مشرف تربية');
    setSupPassword('');
    setShowSupPassword(false);
    setSupIsActive(true);
    setSupError(null);
    setShowSupModal(true);
  };

  const openEditSupModal = (sup: SupervisorAccountItem) => {
    setEditingSupervisor(sup);
    setSupFullName(sup.fullName);
    setSupUsername(sup.username);
    setSupRoleTitle(sup.subject || 'مشرف تربية');
    setSupPassword('');
    setShowSupPassword(false);
    setSupIsActive(sup.isActive);
    setSupError(null);
    setShowSupModal(true);
  };

  const handleSaveSupervisor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSup(true);
    setSupError(null);
    try {
      if (editingSupervisor) {
        await apiRequest(`/api/supervisors/${editingSupervisor.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: supFullName,
            subject: supRoleTitle,
            isActive: supIsActive,
            ...(supPassword.trim() ? { password: supPassword.trim() } : {}),
          }),
        });
      } else {
        await apiRequest('/api/supervisors', {
          method: 'POST',
          body: JSON.stringify({
            fullName: supFullName,
            username: supUsername,
            subject: supRoleTitle,
            password: supPassword,
          }),
        });
      }
      setShowSupModal(false);
      await onDataUpdated();
    } catch (err: any) {
      setSupError(err.message || 'تعذر حفظ حساب مشرف التربية.');
    } finally {
      setSavingSup(false);
    }
  };

  const handleDeleteSupervisor = async (supervisorId: number) => {
    setSupError(null);
    try {
      await apiRequest(`/api/supervisors/${supervisorId}`, {
        method: 'DELETE',
      });
      setConfirmDeleteSupId(null);
      await onDataUpdated();
    } catch (err: any) {
      setSupError(err.message || 'تعذر حذف حساب مشرف التربية.');
    }
  };

  const teacherNameSuggestions = useMemo(() => {
    const names = new Set<string>();
    for (const t of teachers) {
      if (t.fullName.trim()) names.add(t.fullName.trim());
    }
    for (const c of classes) {
      if (c.teacherName && c.teacherName.trim()) {
        names.add(c.teacherName.trim());
      }
    }
    return Array.from(names);
  }, [teachers, classes]);

  const resolvedApiBaseUrl = getApiBaseUrl() || window.location.origin;

  const buildSupervisorIntegrationSpec = () => {
    const baseUrl = resolvedApiBaseUrl;
    return [
      `أضف دعم حسابات مشرفي التربية (قسم المداومة) في تطبيق الهاتف المرتبط بهذا الخادم:`,
      `Base URL: ${baseUrl}`,
      ``,
      `1) تسجيل الدخول (يعيد role: "teacher" أو "supervisor"):`,
      `POST ${baseUrl}/api/auth/login`,
      `Body JSON: { "username": "...", "password": "..." }`,
      `Response: { "token": "...", "account": { "id", "username", "fullName", "role", "subject" } }`,
      `أرسل التوكن في كل الطلبات التالية داخل الهيدر: Authorization: Bearer <token>`,
      ``,
      `2) عند تسجيل دخول مشرف التربية (account.role === "supervisor"):`,
      `- GET ${baseUrl}/api/classes -> يُرجع تلقائياً جميع أقسام المتوسطة ليختار مشرف التربية أي قسم.`,
      `- GET ${baseUrl}/api/staff/teachers -> يُرجع قائمة الأساتذة لاختيار أو اقتراح الأستاذ الغائب: { "teachers": [{ "id", "fullName", "subject" }] }`,
      ``,
      `3) جلب تلاميذ القسم والحصة المختارة (تظهر نتيجة التبرير المعتمدة من لوحة التحكم في status: "excused" و justification و isJustified):`,
      `GET ${baseUrl}/api/attendance/session?classId=<id>&date=YYYY-MM-DD&period=08:00%20-%2009:00`,
      ``,
      `4) إرسال وحفظ ورقة المداومة (يكتفي مشرف التربية بتحديد الغائب absent أو المتأخر late فقط، وكل تلميذ غير محدد يُسجّل تلقائياً كحاضر present، بينما التبرير يتم من لوحة التحكم فقط):`,
      `POST ${baseUrl}/api/attendance/session`,
      `Body JSON: { "classId": 1, "date": "YYYY-MM-DD", "period": "08:00 - 09:00", "subject": "...", "notes": "...", "isDutyCover": true, "absentTeacherName": "اسم الأستاذ الغائب", "entries": [{ "studentId": 1, "status": "absent" }, { "studentId": 2, "status": "late" }] }`,
      ``,
      `5) جلب سجل المداومات المسجلة:`,
      `GET ${baseUrl}/api/duty-sessions`,
    ].join('\n');
  };

  const renderIncomingDutySection = () => (
    <section className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900">
            الوارد في قسم المداومة (من التطبيق والمنصة)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            جميع أوراق المناداة المرسلة من مشرفي التربية عبر التطبيق أو المنصة
            عند غياب الأستاذ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadDutySessions(dutySearch, dutyDateFilter);
            }}
            className="relative w-full sm:w-64"
          >
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={dutySearch}
              onChange={(e) => setDutySearch(e.target.value)}
              placeholder="بحث بالأستاذ الغائب أو المشرف أو القسم..."
              className="w-full h-9 pr-10 pl-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
            />
          </form>

          <input
            type="date"
            value={dutyDateFilter}
            onChange={(e) => setDutyDateFilter(e.target.value)}
            aria-label="تصفية سجل المداومة حسب التاريخ"
            className="h-9 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 tabular-nums transition-all"
          />

          {dutyDateFilter && (
            <button
              type="button"
              onClick={() => setDutyDateFilter('')}
              className="h-9 px-3 text-xs text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
            >
              الكل
            </button>
          )}

          <button
            type="button"
            onClick={() => loadDutySessions(dutySearch, dutyDateFilter)}
            disabled={loadingDutySessions}
            className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingDutySessions ? 'animate-spin' : ''}`}
            />
            <span>تحديث الوارد</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto max-h-[580px] overflow-y-auto">
        <table className="w-full text-right border-collapse">
          <thead className="sticky top-0 z-10">
            <tr className="border-b border-slate-200 bg-slate-50/95 backdrop-blur-xs text-xs font-semibold text-slate-500">
              <th className="py-3 px-4">التاريخ والحصة</th>
              <th className="py-3 px-4">القسم والمادة</th>
              <th className="py-3 px-4">الأستاذ الغائب</th>
              <th className="py-3 px-4">مشرف التربية</th>
              <th className="py-3 px-4">حصيلة التلاميذ</th>
              <th className="py-3 px-4">ملاحظة</th>
              <th className="py-3 px-4 text-left">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {loadingDutySessions ? (
              [1, 2, 3].map((i) => (
                <tr key={i}>
                  <td colSpan={7} className="py-3.5 px-4">
                    <div className="h-5 bg-slate-100 rounded-lg animate-pulse" />
                  </td>
                </tr>
              ))
            ) : dutySessions.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="py-12 text-center text-sm text-slate-500"
                >
                  <div className="space-y-2">
                    <p>لا توجد حصص مداومة واردة بعد.</p>
                    {isAdmin && (
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowApiModal(true)}
                          className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                        >
                          ربط تطبيق مشرفي التربية (API)
                        </button>
                        <span className="text-slate-300" aria-hidden="true">
                          |
                        </span>
                        <button
                          type="button"
                          onClick={() => setSubTab('record')}
                          className="text-xs font-semibold text-slate-700 hover:underline cursor-pointer"
                        >
                          أو تسجيل مداومة يدوياً الآن
                        </button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              dutySessions.map((sess) => (
                <tr key={sess.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 tabular-nums">
                    <div className="text-xs font-semibold text-slate-900">
                      {formatArabicDate(sess.date)}
                    </div>
                    <div className="text-xs text-slate-400" dir="ltr">
                      {sess.period}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">
                      {sess.className}
                    </div>
                    <div className="text-xs text-slate-400">
                      {sess.subject || sess.gradeLevel}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-semibold text-rose-700 text-xs sm:text-sm">
                    {sess.absentTeacherName || '—'}
                  </td>
                  <td className="py-3 px-4 text-xs sm:text-sm text-slate-700">
                    {sess.supervisorName || '—'}
                  </td>
                  <td className="py-3 px-4 text-xs tabular-nums">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex items-center gap-1 text-teal-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {sess.counts.present}
                      </span>
                      <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                        <XCircle className="w-3.5 h-3.5" />
                        {sess.counts.absent}
                      </span>
                      {sess.counts.late > 0 && (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          {sess.counts.late}
                        </span>
                      )}
                      {sess.counts.excused > 0 && (
                        <span className="inline-flex items-center gap-1 text-sky-700">
                          <FileCheck2 className="w-3.5 h-3.5" />
                          {sess.counts.excused}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 max-w-[180px] truncate">
                    {sess.notes || '—'}
                  </td>
                  <td className="py-3 px-4 text-left">
                    <button
                      type="button"
                      onClick={() => handleLoadSessionIntoEditor(sess)}
                      className="px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      عرض / تعديل
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  const renderDutyFormSection = () => (
    <form
      onSubmit={handleSaveDutySession}
      className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden"
    >
      {/* Duty Config Header */}
      <div className="p-5 border-b border-slate-100 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-teal-800">
            <ClipboardCheck className="w-4 h-4 text-teal-700" />
            <span>بيانات المداومة والقسم</span>
          </div>

          {/* Grade Level Filter Strip */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => setGradeFilter('all')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-lg whitespace-nowrap cursor-pointer transition-all ${
                gradeFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              كل الأقسام
            </button>
            {MIDDLE_SCHOOL_GRADES.map((g, idx) => (
              <button
                key={g}
                type="button"
                onClick={() => setGradeFilter(g)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-lg whitespace-nowrap cursor-pointer transition-all ${
                  gradeFilter === g
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {idx + 1} متوسط
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              القسم الدراسي
            </label>
            <select
              required
              value={selectedClassId ? String(selectedClassId) : ''}
              onChange={(e) =>
                setSelectedClassId(
                  e.target.value ? Number(e.target.value) : null
                )
              }
              className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
            >
              {filteredClasses.length === 0 ? (
                <option value="">لا توجد أقسام متاحة</option>
              ) : (
                filteredClasses.map((cls) => (
                  <option key={cls.id} value={String(cls.id)}>
                    {cls.name} ({cls.studentCount} تلميذ)
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5 gap-2">
              <label className="text-xs font-medium text-slate-700">
                الأستاذ الغائب
              </label>
              {selectedClass?.teacherName &&
                absentTeacherName.trim() !==
                  selectedClass.teacherName.trim() && (
                  <button
                    type="button"
                    onClick={() =>
                      setAbsentTeacherName(selectedClass.teacherName)
                    }
                    className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer truncate max-w-[160px]"
                    title={`تعبئة اسم أستاذ القسم: ${selectedClass.teacherName}`}
                  >
                    أستاذ القسم: {selectedClass.teacherName}
                  </button>
                )}
            </div>
            <input
              type="text"
              required
              list="duty-absent-teacher-list"
              value={absentTeacherName}
              onChange={(e) => setAbsentTeacherName(e.target.value)}
              placeholder="اكتب أو اختر اسم الأستاذ الغائب..."
              className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
            />
            <datalist id="duty-absent-teacher-list">
              {teacherNameSuggestions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              التاريخ (الأحد – الخميس)
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 tabular-nums transition-all"
            />
            {isWeekendDate(date) && (
              <p className="mt-1 text-[11px] font-medium text-amber-700">
                تنبيه: يوما الجمعة والسبت عطلة أسبوعية ولا توجد دراسة.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              الحصة الزمنية
            </label>
            <select
              required
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 tabular-nums transition-all"
            >
              {PERIOD_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              المادة (مواد الطور المتوسط - اختياري)
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
            >
              <option value="">— اختر المادة —</option>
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              ملاحظة المداومة / سبب غياب الأستاذ (اختياري)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: غياب مبرر، تكليف مشرف التربية بالمناداة..."
              className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
            />
          </div>
        </div>
      </div>

      {sessionError && (
        <div
          role="alert"
          className="mx-5 mt-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm"
        >
          {sessionError}
        </div>
      )}
      {sessionSuccess && (
        <div
          role="status"
          className="mx-5 mt-4 p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs sm:text-sm flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
          <span>{sessionSuccess}</span>
        </div>
      )}

      {existingSession && (
        <div className="mx-5 mt-4 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            هذه الحصة مسجلة مسبقاً من طرف{' '}
            <strong className="text-slate-900">
              {existingSession.isDutyCover
                ? existingSession.supervisorName || existingSession.teacherName
                : existingSession.teacherName}
            </strong>
            {existingSession.isDutyCover &&
              existingSession.absentTeacherName && (
                <>
                  {' '}
                  (مداومة عن الأستاذ الغائب:{' '}
                  <strong className="text-slate-900">
                    {existingSession.absentTeacherName}
                  </strong>
                  )
                </>
              )}
          </span>
          <span className="text-slate-500">يمكنك تعديل الحالات وحفظ التحديث</span>
        </div>
      )}

      <div className="px-5 py-3.5 mt-4 bg-slate-50/80 border-y border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
          <span className="font-semibold text-slate-800">
            التلاميذ: {counts.total}
          </span>
          <span className="text-teal-700 font-medium">
            حاضر: {counts.present}
          </span>
          <span className="text-rose-700 font-semibold">
            غائب: {counts.absent}
          </span>
          <span className="text-amber-700 font-medium">
            متأخر: {counts.late}
          </span>
          <span className="text-sky-700 font-medium">
            مبرر: {counts.excused}
          </span>
        </div>

        <button
          type="button"
          onClick={markAllPresent}
          disabled={roster.length === 0 || loadingRoster}
          className="h-8 px-3 text-xs font-medium text-teal-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          تصفير التحديد (الجميع حاضر)
        </button>
      </div>

      <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
        <table className="w-full text-right border-collapse">
          <thead className="sticky top-0 z-10">
            <tr className="border-b border-slate-200 bg-white text-xs font-semibold text-slate-500">
              <th className="py-3 px-4 w-24">الرمز</th>
              <th className="py-3 px-4">اسم التلميذ</th>
              <th className="py-3 px-4">تحديد الغياب / التأخر</th>
              <th className="py-3 px-4">نتيجة التبرير (من لوحة التحكم)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {loadingRoster ? (
              [1, 2, 3, 4, 5].map((i) => (
                <tr key={i}>
                  <td colSpan={4} className="py-3 px-4">
                    <div className="h-6 bg-slate-100 rounded-lg animate-pulse" />
                  </td>
                </tr>
              ))
            ) : !selectedClass ? (
              <tr>
                <td
                  colSpan={4}
                  className="py-10 text-center text-sm text-slate-500"
                >
                  اختر قسماً لعرض قائمة التلاميذ.
                </td>
              </tr>
            ) : roster.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="py-10 text-center text-sm text-slate-500"
                >
                  <div className="flex flex-col items-center gap-2">
                    <Users className="w-6 h-6 text-slate-300" />
                    <span>لا يوجد تلاميذ مسجلون في هذا القسم بعد.</span>
                  </div>
                </td>
              </tr>
            ) : (
              roster.map((entry) => (
                <tr
                  key={entry.student.id}
                  className={
                    entry.status === 'absent'
                      ? 'bg-rose-50/40'
                      : entry.status === 'late'
                      ? 'bg-amber-50/30'
                      : entry.status === 'excused'
                      ? 'bg-sky-50/30'
                      : 'hover:bg-slate-50/80'
                  }
                >
                  <td className="py-3 px-4 text-xs text-slate-500 font-mono-num">
                    {entry.student.studentCode}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">
                      {entry.student.fullName}
                    </div>
                    {entry.student.guardianPhone && (
                      <div
                        className="text-[11px] text-slate-400 font-mono-num"
                        dir="ltr"
                      >
                        {entry.student.guardianPhone}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    {entry.status === 'excused' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-800 whitespace-nowrap">
                        <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                        <span>مبرر (معتمد من لوحة التحكم)</span>
                      </span>
                    ) : (
                      <div className="inline-flex flex-wrap items-center gap-1.5">
                        {STATUS_BUTTONS.map((btn) => {
                          const isSelected = entry.status === btn.id;
                          return (
                            <button
                              key={btn.id}
                              type="button"
                              onClick={() =>
                                updateStudentStatus(entry.student.id, btn.id)
                              }
                              aria-label={`${entry.student.fullName}: ${STATUS_LABELS[btn.id]}`}
                              className={`h-9 px-3.5 text-xs font-semibold rounded-xl border transition-all cursor-pointer whitespace-nowrap active:scale-[0.98] ${
                                isSelected
                                  ? btn.activeClass
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {btn.label}
                            </button>
                          );
                        })}
                        {entry.status === 'present' && (
                          <span className="text-[11px] font-medium text-teal-700 px-1.5">
                            حاضر تلقائياً
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs">
                    {entry.status === 'excused' ? (
                      <span className="text-sky-800 font-medium">
                        {entry.justification || 'تم تبرير الغياب من الإدارة'}
                      </span>
                    ) : entry.status === 'absent' || entry.status === 'late' ? (
                      <span className="text-slate-500">
                        بانتظار التبرير من لوحة التحكم
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="p-4 sm:px-5 bg-slate-50/80 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-slate-600">
          مشرف التربية:{' '}
          <strong className="text-slate-900">{account.fullName}</strong>
          {absentTeacherName.trim() && (
            <>
              {' '}
              · الأستاذ الغائب:{' '}
              <strong className="text-slate-900">
                {absentTeacherName.trim()}
              </strong>
            </>
          )}
        </div>

        <button
          type="submit"
          disabled={savingSession || loadingRoster || roster.length === 0}
          className="h-11 px-5 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap active:scale-[0.985]"
        >
          {savingSession ? 'جاري حفظ المداومة...' : 'حفظ ورقة المداومة والغيابات'}
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              {isAdmin
                ? 'حسابات مشرفي التربية وقسم المداومة (تطبيق الهاتف والمنصة)'
                : 'قسم المداومة — تغطية غياب الأساتذة'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAdmin
                ? 'أنشئ حسابات مشرفي التربية واربطها بتطبيق الهاتف تماماً مثل الأساتذة؛ جميع حصص المداومة المرسلة تصل مباشرة هنا.'
                : 'في حالة غياب الأستاذ، اختر أي قسم في المتوسطة واكتب اسم الأستاذ الغائب وسجّل حضور وغياب التلاميذ.'}
            </p>
          </div>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowApiModal(true)}
              className="h-9 px-3.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>ربط تطبيق مشرفي التربية (API)</span>
            </button>

            <button
              type="button"
              onClick={openCreateSupModal}
              className="h-9 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-[0.985]"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مشرف تربية</span>
            </button>
          </div>
        )}
      </div>

      {/* Admin Sub-tabs */}
      {isAdmin && (
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/60 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setSubTab('incoming')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer tabular-nums ${
              subTab === 'incoming'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            الوارد في المداومة ({dutySessions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('accounts')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer tabular-nums ${
              subTab === 'accounts'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            حسابات مشرفي التربية ({supervisors.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('record')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer ${
              subTab === 'record'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            تسجيل مداومة يدوياً
          </button>
        </div>
      )}

      {/* ADMIN VIEW: INCOMING DUTY SESSIONS */}
      {isAdmin && subTab === 'incoming' && renderIncomingDutySection()}

      {/* ADMIN VIEW: SUPERVISOR ACCOUNTS TABLE */}
      {isAdmin && subTab === 'accounts' && (
        <div className="space-y-4">
          {supError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
              {supError}
            </div>
          )}

          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold text-slate-500">
                    <th className="py-3 px-4">الاسم الكامل</th>
                    <th className="py-3 px-4">اسم المستخدم</th>
                    <th className="py-3 px-4">الصفة / المهمة</th>
                    <th className="py-3 px-4">حصص المداومة</th>
                    <th className="py-3 px-4">الحالة</th>
                    <th className="py-3 px-4 text-left">إدارة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {supervisors.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-12 text-center text-sm text-slate-500"
                      >
                        <div className="space-y-2">
                          <p>لا توجد حسابات مشرفي تربية مسجلة بعد.</p>
                          <button
                            type="button"
                            onClick={openCreateSupModal}
                            className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                          >
                            إنشاء أول حساب مشرف تربية الآن
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    supervisors.map((sup) => (
                      <tr key={sup.id} className="hover:bg-slate-50/80">
                        <td className="py-3.5 px-4 font-semibold text-slate-900">
                          {sup.fullName}
                        </td>
                        <td
                          className="py-3.5 px-4 text-xs font-mono-num text-slate-600 text-right"
                          dir="ltr"
                        >
                          {sup.username}
                        </td>
                        <td className="py-3.5 px-4 text-slate-700">
                          {sup.subject || 'مشرف تربية'}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-semibold text-slate-800 tabular-nums">
                          {sup.dutySessionsCount}
                        </td>
                        <td className="py-3.5 px-4">
                          {sup.isActive ? (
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
                              onClick={() => openEditSupModal(sup)}
                              className="p-2 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-xl cursor-pointer"
                              title="تعديل الحساب أو تغيير كلمة المرور"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {confirmDeleteSupId === sup.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSupervisor(sup.id)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSupId(null)}
                                  className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSupId(sup.id)}
                                className="p-2 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-xl cursor-pointer"
                                title="حذف الحساب"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* RECORD DUTY FORM */}
      {(!isAdmin || subTab === 'record') && (
        <div className="space-y-6">
          {renderDutyFormSection()}
          {!isAdmin && renderIncomingDutySection()}
        </div>
      )}

      {/* Create / Edit Supervisor Account Modal (Admin Only) */}
      {showSupModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5 shadow-xl animate-modal-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-teal-700" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  {editingSupervisor
                    ? `تعديل حساب ${editingSupervisor.fullName}`
                    : 'إنشاء حساب مشرف تربية جديد'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSupModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {supError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                {supError}
              </div>
            )}

            <form onSubmit={handleSaveSupervisor} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  الاسم الكامل لمشرف التربية
                </label>
                <input
                  type="text"
                  required
                  value={supFullName}
                  onChange={(e) => setSupFullName(e.target.value)}
                  placeholder="مثال: مشرف التربية عبد القادر بن عمر"
                  className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                />
              </div>

              {!editingSupervisor && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    اسم المستخدم للدخول (بالإنجليزية بدون مسافات)
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={supUsername}
                    onChange={(e) => setSupUsername(e.target.value)}
                    placeholder="sup_omar"
                    className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 text-left transition-all"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  الصفة / المهمة
                </label>
                <input
                  type="text"
                  value={supRoleTitle}
                  onChange={(e) => setSupRoleTitle(e.target.value)}
                  placeholder="مشرف تربية"
                  className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {editingSupervisor
                    ? 'كلمة مرور جديدة (اتركها فارغة للإبقاء على الحالية)'
                    : 'كلمة المرور'}
                </label>
                <div className="relative">
                  <input
                    type={showSupPassword ? 'text' : 'password'}
                    required={!editingSupervisor}
                    minLength={4}
                    dir="ltr"
                    value={supPassword}
                    onChange={(e) => setSupPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full h-10 pr-3 pl-10 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 text-left transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSupPassword((v) => !v)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={
                      showSupPassword
                        ? 'إخفاء كلمة المرور'
                        : 'إظهار كلمة المرور'
                    }
                  >
                    {showSupPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {editingSupervisor && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={supIsActive}
                    onChange={(e) => setSupIsActive(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>الحساب مفعّل ويمكن لمشرف التربية تسجيل الدخول</span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSupModal(false)}
                  className="h-10 px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingSup}
                  className="h-10 px-5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer disabled:opacity-60 active:scale-[0.985]"
                >
                  {savingSup ? 'جاري الحفظ...' : 'حفظ الحساب'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* External Supervisor Mobile App API Connection Modal (Admin Only) */}
      {showApiModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg p-6 space-y-5 shadow-xl animate-modal-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-teal-700" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  ربط تطبيق مشرفي التربية بقسم المداومة عبر الـ API
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowApiModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              يسجل مشرف التربية دخوله من تطبيق الهاتف بنفس نقطة الدخول ثم تظهر
              له جميع أقسام المتوسطة مع إمكانية كتابة اسم الأستاذ الغائب، وتصل
              الغيابات فوراً إلى <strong>قسم المداومة</strong> (مع إرسال الجلسة
              في{' '}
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
                  className="flex-1 h-9 px-3 text-xs font-mono-num bg-slate-50 border border-slate-200 rounded-xl text-left"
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
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  {copiedBaseUrl ? 'تم النسخ' : 'نسخ'}
                </button>
              </div>
            </div>

            <div
              className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs font-mono-num"
              dir="ltr"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-teal-700 font-semibold">
                  POST /api/auth/login
                </span>
                <span className="text-slate-500 font-sans" dir="rtl">
                  دخول مشرف التربية (role: supervisor)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-800 font-semibold">
                  GET /api/classes
                </span>
                <span className="text-slate-500 font-sans" dir="rtl">
                  جلب جميع أقسام المتوسطة لمشرف التربية
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-800 font-semibold">
                  GET /api/staff/teachers
                </span>
                <span className="text-slate-500 font-sans" dir="rtl">
                  جلب قائمة الأساتذة للاختيار عند الغياب
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-teal-700 font-semibold">
                  POST /api/attendance/session
                </span>
                <span className="text-slate-500 font-sans" dir="rtl">
                  إرسال المداومة + absentTeacherName + التلاميذ
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-800 font-semibold">
                  GET /api/duty-sessions
                </span>
                <span className="text-slate-500 font-sans" dir="rtl">
                  جلب سجل المداومات الواردة
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      buildSupervisorIntegrationSpec()
                    );
                    setCopiedPrompt(true);
                    setTimeout(() => setCopiedPrompt(false), 2500);
                  } catch {
                    // ignore
                  }
                }}
                className="h-10 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer flex items-center gap-1.5 active:scale-[0.985]"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>تم نسخ مواصفات ربط تطبيق مشرفي التربية</span>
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
                className="h-10 px-5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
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
