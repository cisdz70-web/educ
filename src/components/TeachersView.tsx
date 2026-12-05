import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CalendarClock,
  Check,
  Code2,
  Copy,
  DoorOpen,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type {
  ClassFreeSlotInfo,
  ClassItem,
  SessionSubstitutionItem,
  TeacherAccountItem,
  TeacherScheduleSlotItem,
} from '../types.ts';
import {
  apiRequest,
  formatArabicDate,
  getApiBaseUrl,
  getDefaultSchoolDate,
  isWeekendDate,
  MIDDLE_SCHOOL_SUBJECTS,
  PERIOD_OPTIONS,
} from '../lib/api.ts';
import { SCHOOL_WEEK_DAYS } from '../lib/schedule-utils.ts';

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
  const [subTab, setSubTab] = useState<'accounts' | 'timetable' | 'substitutions'>(
    'accounts'
  );

  // Inline delete confirmations
  const [confirmDeleteTeacherId, setConfirmDeleteTeacherId] = useState<
    number | null
  >(null);
  const [confirmDeleteSubId, setConfirmDeleteSubId] = useState<number | null>(
    null
  );

  // Account Create / Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editingTeacher, setEditingTeacher] =
    useState<TeacherAccountItem | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [subject, setSubject] = useState('');
  const [assignedClassIds, setAssignedClassIds] = useState<number[]>([]);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showApiModal, setShowApiModal] = useState(false);
  const [copiedBaseUrl, setCopiedBaseUrl] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // Weekly Timetable State
  const [allSchedules, setAllSchedules] = useState<TeacherScheduleSlotItem[]>(
    []
  );
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [selectedScheduleTeacherId, setSelectedScheduleTeacherId] = useState<
    number | null
  >(teachers[0]?.id ?? null);

  // Slot Editor Modal
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [slotDayOfWeek, setSlotDayOfWeek] = useState<number>(0);
  const [slotPeriod, setSlotPeriod] = useState<string>(PERIOD_OPTIONS[0]);
  const [slotClassId, setSlotClassId] = useState<number | ''>('');
  const [slotRoom, setSlotRoom] = useState('');
  const [slotSubject, setSlotSubject] = useState('');
  const [slotExistingId, setSlotExistingId] = useState<number | null>(null);
  const [savingSlot, setSavingSlot] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);

  // Substitutions & Free Slots State
  const [substitutions, setSubstitutions] = useState<SessionSubstitutionItem[]>(
    []
  );
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [subDate, setSubDate] = useState<string>(() => getDefaultSchoolDate());
  const [freeSlotsData, setFreeSlotsData] = useState<ClassFreeSlotInfo[]>([]);
  const [loadingFreeSlots, setLoadingFreeSlots] = useState(false);

  // New Substitution Form State
  const [subTeacherId, setSubTeacherId] = useState<number | ''>(
    teachers[0]?.id ?? ''
  );
  const [subReasonType, setSubReasonType] = useState<
    'absent_teacher' | 'free_slot'
  >('absent_teacher');
  const [subClassId, setSubClassId] = useState<number | ''>(
    classes[0]?.id ?? ''
  );
  const [subPeriod, setSubPeriod] = useState<string>(PERIOD_OPTIONS[0]);
  const [subRoom, setSubRoom] = useState('');
  const [subSubject, setSubSubject] = useState('');
  const [subAbsentTeacherId, setSubAbsentTeacherId] = useState<number | ''>('');
  const [subAbsentTeacherName, setSubAbsentTeacherName] = useState('');
  const [subOriginalDate, setSubOriginalDate] = useState('');
  const [subOriginalPeriod, setSubOriginalPeriod] = useState('');
  const [subNotes, setSubNotes] = useState('');
  const [savingSub, setSavingSub] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);
  const [subSuccess, setSubSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (
      teachers.length > 0 &&
      !teachers.some((t) => t.id === selectedScheduleTeacherId)
    ) {
      setSelectedScheduleTeacherId(teachers[0].id);
    } else if (teachers.length === 0) {
      setSelectedScheduleTeacherId(null);
    }
  }, [teachers, selectedScheduleTeacherId]);

  useEffect(() => {
    if (teachers.length > 0 && subTeacherId === '') {
      setSubTeacherId(teachers[0].id);
    }
  }, [teachers, subTeacherId]);

  useEffect(() => {
    if (classes.length > 0 && subClassId === '') {
      setSubClassId(classes[0].id);
      setSubRoom(classes[0].room || '');
    }
  }, [classes, subClassId]);

  const loadAllSchedules = useCallback(async () => {
    setLoadingSchedules(true);
    try {
      const res = await apiRequest<{ schedules: TeacherScheduleSlotItem[] }>(
        '/api/schedules'
      );
      setAllSchedules(res.schedules);
    } catch (err: any) {
      setError(err.message || 'تعذر تحميل التوقيت الأسبوعي.');
    } finally {
      setLoadingSchedules(false);
    }
  }, []);

  const loadSubstitutions = useCallback(async () => {
    setLoadingSubs(true);
    try {
      const res = await apiRequest<{
        substitutions: SessionSubstitutionItem[];
      }>('/api/substitutions');
      setSubstitutions(res.substitutions);
    } catch (err: any) {
      setSubError(err.message || 'تعذر تحميل سجل تعويض الحصص.');
    } finally {
      setLoadingSubs(false);
    }
  }, []);

  const loadFreeSlots = useCallback(async (targetDate: string) => {
    if (!targetDate) return;
    setLoadingFreeSlots(true);
    try {
      const res = await apiRequest<{
        classes: ClassFreeSlotInfo[];
      }>(`/api/schedule/free-slots?date=${encodeURIComponent(targetDate)}`);
      setFreeSlotsData(res.classes);
    } catch {
      setFreeSlotsData([]);
    } finally {
      setLoadingFreeSlots(false);
    }
  }, []);

  useEffect(() => {
    loadAllSchedules();
    loadSubstitutions();
  }, [loadAllSchedules, loadSubstitutions]);

  useEffect(() => {
    if (subDate) {
      loadFreeSlots(subDate);
    }
  }, [subDate, loadFreeSlots]);

  const selectedScheduleTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedScheduleTeacherId) || null,
    [teachers, selectedScheduleTeacherId]
  );

  const selectedTeacherSlotsMap = useMemo(() => {
    const map = new Map<string, TeacherScheduleSlotItem>();
    for (const s of allSchedules) {
      if (s.teacherAccountId === selectedScheduleTeacherId) {
        map.set(`${s.dayOfWeek}:${s.period}`, s);
      }
    }
    return map;
  }, [allSchedules, selectedScheduleTeacherId]);

  const slotConflictMapForSelectedSlot = useMemo(() => {
    const map = new Map<number, TeacherScheduleSlotItem>();
    for (const s of allSchedules) {
      if (
        s.dayOfWeek === slotDayOfWeek &&
        s.period === slotPeriod &&
        s.teacherAccountId !== selectedScheduleTeacherId
      ) {
        map.set(s.classId, s);
      }
    }
    return map;
  }, [allSchedules, slotDayOfWeek, slotPeriod, selectedScheduleTeacherId]);

  const selectedTeacherWeeklyCount = useMemo(
    () =>
      allSchedules.filter(
        (s) => s.teacherAccountId === selectedScheduleTeacherId
      ).length,
    [allSchedules, selectedScheduleTeacherId]
  );

  const openCreateModal = () => {
    setEditingTeacher(null);
    setFullName('');
    setUsername('');
    setSubject('');
    setAssignedClassIds([]);
    setPassword('');
    setShowPassword(false);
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
    setShowPassword(false);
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
      await Promise.all([onRefreshTeachers(), loadAllSchedules()]);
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
      setConfirmDeleteTeacherId(null);
      await Promise.all([
        onRefreshTeachers(),
        loadAllSchedules(),
        loadSubstitutions(),
      ]);
    } catch (err: any) {
      setError(err.message || 'تعذر حذف حساب الأستاذ.');
    }
  };

  const openSlotEditor = (dayOfWeek: number, period: string) => {
    if (!selectedScheduleTeacher) return;
    const existing = selectedTeacherSlotsMap.get(`${dayOfWeek}:${period}`);
    setSlotDayOfWeek(dayOfWeek);
    setSlotPeriod(period);
    setSlotExistingId(existing?.id ?? null);
    if (existing) {
      setSlotClassId(existing.classId);
      setSlotRoom(existing.room || existing.classRoom || '');
      setSlotSubject(existing.subject || selectedScheduleTeacher.subject || '');
    } else {
      const firstFreeClass = classes.find(
        (c) =>
          !allSchedules.some(
            (s) =>
              s.dayOfWeek === dayOfWeek &&
              s.period === period &&
              s.classId === c.id &&
              s.teacherAccountId !== selectedScheduleTeacher.id
          )
      );
      setSlotClassId(firstFreeClass?.id ?? classes[0]?.id ?? '');
      setSlotRoom(firstFreeClass?.room || classes[0]?.room || '');
      setSlotSubject(selectedScheduleTeacher.subject || '');
    }
    setSlotError(null);
    setSlotModalOpen(true);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedScheduleTeacher || !slotClassId) {
      setSlotError('يرجى اختيار القسم الدراسي.');
      return;
    }
    setSavingSlot(true);
    setSlotError(null);
    try {
      await apiRequest(`/api/teachers/${selectedScheduleTeacher.id}/schedule`, {
        method: 'PUT',
        body: JSON.stringify({
          classId: Number(slotClassId),
          dayOfWeek: slotDayOfWeek,
          period: slotPeriod,
          room: slotRoom.trim(),
          subject: slotSubject.trim(),
        }),
      });
      setSlotModalOpen(false);
      await Promise.all([
        loadAllSchedules(),
        loadFreeSlots(subDate),
        onRefreshTeachers(),
      ]);
    } catch (err: any) {
      setSlotError(err.message || 'تعذر حفظ الحصة في التوقيت الأسبوعي.');
    } finally {
      setSavingSlot(false);
    }
  };

  const handleDeleteSlot = async (teacherId: number, slotId: number) => {
    setSlotError(null);
    try {
      await apiRequest(`/api/teachers/${teacherId}/schedule/${slotId}`, {
        method: 'DELETE',
      });
      setSlotModalOpen(false);
      await Promise.all([loadAllSchedules(), loadFreeSlots(subDate)]);
    } catch (err: any) {
      setSlotError(err.message || 'تعذر حذف الحصة.');
    }
  };

  const handleSelectFreePeriodQuick = (cls: ClassFreeSlotInfo, period: string) => {
    setSubReasonType('free_slot');
    setSubClassId(cls.classId);
    setSubPeriod(period);
    setSubRoom(cls.defaultRoom || '');
    setSubAbsentTeacherId('');
    setSubAbsentTeacherName('');
    setSubError(null);
    setSubSuccess(null);
  };

  const handleSelectOccupiedSlotForAbsence = (
    cls: ClassFreeSlotInfo,
    occ: ClassFreeSlotInfo['occupiedSlots'][number]
  ) => {
    setSubReasonType('absent_teacher');
    setSubClassId(cls.classId);
    setSubPeriod(occ.period);
    setSubRoom(occ.room || cls.defaultRoom || '');
    setSubAbsentTeacherId(occ.teacherId);
    setSubAbsentTeacherName(occ.teacherName);
    setSubError(null);
    setSubSuccess(null);
  };

  const handleCreateSubstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subTeacherId || !subClassId || !subDate || !subPeriod) {
      setSubError('يرجى تحديد الأستاذ المعوِّض والقسم والتاريخ والحصة.');
      return;
    }
    setSavingSub(true);
    setSubError(null);
    setSubSuccess(null);
    try {
      await apiRequest('/api/substitutions', {
        method: 'POST',
        body: JSON.stringify({
          substituteTeacherId: Number(subTeacherId),
          classId: Number(subClassId),
          date: subDate,
          period: subPeriod,
          room: subRoom.trim(),
          subject: subSubject.trim(),
          reasonType: subReasonType,
          absentTeacherId:
            subReasonType === 'absent_teacher' && subAbsentTeacherId
              ? Number(subAbsentTeacherId)
              : null,
          absentTeacherName:
            subReasonType === 'absent_teacher'
              ? subAbsentTeacherName.trim()
              : '',
          originalDate: subOriginalDate.trim(),
          originalPeriod: subOriginalPeriod.trim(),
          notes: subNotes.trim(),
        }),
      });
      setSubSuccess(
        'تم تسجيل تعويض الحصة بنجاح وسيتزامن مباشرة مع تطبيق هاتف الأستاذ.'
      );
      setSubNotes('');
      setSubOriginalDate('');
      setSubOriginalPeriod('');
      await Promise.all([loadSubstitutions(), loadFreeSlots(subDate)]);
    } catch (err: any) {
      setSubError(err.message || 'تعذر تسجيل تعويض الحصة.');
    } finally {
      setSavingSub(false);
    }
  };

  const handleDeleteSubstitution = async (id: number) => {
    setSubError(null);
    try {
      await apiRequest(`/api/substitutions/${id}`, { method: 'DELETE' });
      setConfirmDeleteSubId(null);
      await Promise.all([loadSubstitutions(), loadFreeSlots(subDate)]);
    } catch (err: any) {
      setSubError(err.message || 'تعذر إلغاء تعويض الحصة.');
    }
  };

  const resolvedApiBaseUrl = getApiBaseUrl() || window.location.origin;

  const buildAiStudioIntegrationSpec = () => {
    const baseUrl = resolvedApiBaseUrl;
    return [
      `اربط تطبيق الأساتذة بهذا الخادم المركزي لقاعدة البيانات مع مزامنة التوقيت الأسبوعي وتعويض الحصص:`,
      `Base URL: ${baseUrl}`,
      ``,
      `1) تسجيل دخول الأستاذ:`,
      `POST ${baseUrl}/api/auth/login`,
      `Body JSON: { "username": "...", "password": "..." }`,
      `Response: { "token": "...", "account": { "id", "username", "fullName", "role", "subject" } }`,
      `أرسل التوكن في كل الطلبات التالية داخل الهيدر: Authorization: Bearer <token>`,
      ``,
      `2) مطابقة توقيت الهاتف مع الحصة الحالية للأستاذ (القسم + الحجرة + التعويض إن وجد):`,
      `أرسل تاريخ ووقت الهاتف المحلي YYYY-MM-DD و HH:MM:`,
      `GET ${baseUrl}/api/teacher/active-slot?date=YYYY-MM-DD&time=HH:MM`,
      `Response: {`,
      `  "timeStatus": "in_period | break | before_hours | after_hours | weekend",`,
      `  "matchedPeriod": "08:00 - 09:00",`,
      `  "nextPeriod": "09:00 - 10:00",`,
      `  "activeSlot": { "classId", "className", "gradeLevel", "room", "subject", "period", "isSubstitution", "reasonType", "absentTeacherName", "sessionSubmitted" } | null,`,
      `  "todaySlots": [ ... ]`,
      `}`,
      ``,
      `3) جلب التوقيت الأسبوعي الكامل للأستاذ:`,
      `GET ${baseUrl}/api/teacher/schedule -> { "slots": [...], "substitutions": [...] }`,
      ``,
      `4) جلب حصص الفراغ والحصص المبرمجة للأقسام (لاختيار تعويض غياب أستاذ آخر أو حصة فراغ في توقيت القسم):`,
      `GET ${baseUrl}/api/schedule/free-slots?date=YYYY-MM-DD`,
      ``,
      `5) تسجيل تعويض حصة من الهاتف:`,
      `POST ${baseUrl}/api/substitutions`,
      `Body JSON (حصة فراغ): { "classId": 1, "date": "YYYY-MM-DD", "period": "10:15 - 11:15", "room": "قاعة 03", "reasonType": "free_slot", "originalDate": "YYYY-MM-DD", "originalPeriod": "08:00 - 09:00", "notes": "..." }`,
      `Body JSON (غياب أستاذ آخر): { "classId": 1, "date": "YYYY-MM-DD", "period": "09:00 - 10:00", "room": "قاعة 03", "reasonType": "absent_teacher", "absentTeacherName": "الأستاذ الغائب", "notes": "..." }`,
      ``,
      `6) جلب تلاميذ الحصة وحفظ ورقة الغياب:`,
      `GET ${baseUrl}/api/attendance/session?classId=<id>&date=YYYY-MM-DD&period=08:00%20-%2009:00`,
      `POST ${baseUrl}/api/attendance/session`,
      `Body JSON: { "classId": 1, "date": "YYYY-MM-DD", "period": "08:00 - 09:00", "subject": "...", "notes": "", "entries": [{ "studentId": 1, "status": "absent" }, { "studentId": 2, "status": "late" }] }`,
    ].join('\n');
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              حسابات الأساتذة والتوقيت الأسبوعي وتعويض الحصص
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              حدد التوقيت الأسبوعي لكل أستاذ (القسم والحجرة لكل حصة) ليتماشى تطبيق
              الهاتف تلقائياً مع الساعة الفعلية، مع إمكانية تعويض الحصص عند غياب
              أستاذ أو في حصص الفراغ.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowApiModal(true)}
            className="h-9 px-3.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>ربط تطبيق الأساتذة (API)</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="h-9 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-[0.985]"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة أستاذ</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/60 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setSubTab('accounts')}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer tabular-nums ${
            subTab === 'accounts'
              ? 'bg-white text-slate-900 shadow-xs font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          حسابات الأساتذة ({teachers.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('timetable')}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer tabular-nums ${
            subTab === 'timetable'
              ? 'bg-white text-slate-900 shadow-xs font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          التوقيت الأسبوعي ({allSchedules.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('substitutions')}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer tabular-nums ${
            subTab === 'substitutions'
              ? 'bg-white text-slate-900 shadow-xs font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          تعويض الحصص وحصص الفراغ ({substitutions.length})
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {/* SUB-TAB 1: TEACHERS ACCOUNTS TABLE */}
      {subTab === 'accounts' && (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">الاسم الكامل</th>
                  <th className="py-3 px-4">اسم المستخدم</th>
                  <th className="py-3 px-4">المادة</th>
                  <th className="py-3 px-4">الأقسام المسندة</th>
                  <th className="py-3 px-4">الحصص الأسبوعية</th>
                  <th className="py-3 px-4">الحالة</th>
                  <th className="py-3 px-4 text-left">إدارة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {teachers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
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
                  teachers.map((t) => {
                    const weeklyHoursCount = allSchedules.filter(
                      (s) => s.teacherAccountId === t.id
                    ).length;
                    return (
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
                        <td className="py-3.5 px-4 text-xs tabular-nums">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedScheduleTeacherId(t.id);
                              setSubTab('timetable');
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline cursor-pointer whitespace-nowrap"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            <span>
                              {weeklyHoursCount > 0
                                ? `${weeklyHoursCount} حصة أسبوعياً`
                                : 'إعداد التوقيت'}
                            </span>
                          </button>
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
                              onClick={() => {
                                setSelectedScheduleTeacherId(t.id);
                                setSubTab('timetable');
                              }}
                              className="p-2 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-xl cursor-pointer"
                              title="تعديل التوقيت الأسبوعي"
                            >
                              <CalendarClock className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(t)}
                              className="p-2 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-xl cursor-pointer"
                              title="تعديل الحساب أو تغيير كلمة المرور"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {confirmDeleteTeacherId === t.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(t.id)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteTeacherId(null)
                                  }
                                  className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTeacherId(t.id)}
                                className="p-2 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-xl cursor-pointer"
                                title="حذف الحساب"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: WEEKLY TIMETABLE GRID */}
      {subTab === 'timetable' && (
        <section className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label
                  htmlFor="timetable-teacher-select"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  اختر الأستاذ لعرض وتعديل توقيته الأسبوعي
                </label>
                <select
                  id="timetable-teacher-select"
                  value={
                    selectedScheduleTeacherId
                      ? String(selectedScheduleTeacherId)
                      : ''
                  }
                  onChange={(e) =>
                    setSelectedScheduleTeacherId(
                      e.target.value ? Number(e.target.value) : null
                    )
                  }
                  className="min-w-[240px] h-10 px-3 text-sm font-medium bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 transition-all"
                >
                  {teachers.length === 0 ? (
                    <option value="">لا يوجد أساتذة مسجلون</option>
                  ) : (
                    teachers.map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        {t.fullName}
                        {t.subject ? ` (${t.subject})` : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {selectedScheduleTeacher && (
                <div className="text-xs text-slate-600 pt-4 sm:pt-5 flex flex-wrap items-center gap-2 tabular-nums">
                  <span>
                    المادة:{' '}
                    <strong className="text-slate-900">
                      {selectedScheduleTeacher.subject || 'غير محددة'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    مجموع الحصص:{' '}
                    <strong className="text-teal-700">
                      {selectedTeacherWeeklyCount} حصة
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={loadAllSchedules}
              disabled={loadingSchedules}
              className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingSchedules ? 'animate-spin' : ''
                }`}
              />
              <span>تحديث الجدول</span>
            </button>
          </div>

          {!selectedScheduleTeacher ? (
            <div className="p-12 text-center text-sm text-slate-500">
              أضف أستاذاً أولاً لتتمكن من ضبط توقيته الأسبوعي.
            </div>
          ) : classes.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              أضف الأقسام الدراسية أولاً من تبويب «الأقسام والتلاميذ» لإسنادها في
              التوقيت الأسبوعي.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse min-w-[780px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3 w-32">الحصة الزمنية</th>
                    {SCHOOL_WEEK_DAYS.map((day) => (
                      <th key={day.dayOfWeek} className="py-3 px-3 text-center">
                        {day.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {PERIOD_OPTIONS.map((period) => (
                    <tr key={period} className="hover:bg-slate-50/30">
                      <td className="py-3 px-3 font-semibold text-slate-700 tabular-nums whitespace-nowrap bg-slate-50/60 border-l border-slate-100">
                        <span dir="ltr">{period}</span>
                      </td>
                      {SCHOOL_WEEK_DAYS.map((day) => {
                        const slot = selectedTeacherSlotsMap.get(
                          `${day.dayOfWeek}:${period}`
                        );
                        return (
                          <td
                            key={day.dayOfWeek}
                            className="p-2 align-top border-l border-slate-100 last:border-l-0"
                          >
                            {slot ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openSlotEditor(day.dayOfWeek, period)
                                }
                                className="w-full text-right p-2.5 rounded-xl border border-teal-200/90 bg-teal-50/60 hover:bg-teal-50 transition-all cursor-pointer space-y-1 active:scale-[0.985]"
                              >
                                <div className="font-bold text-slate-900 truncate">
                                  {slot.className}
                                </div>
                                <div className="flex items-center gap-1 text-[11px] text-teal-800 font-medium truncate">
                                  <DoorOpen className="w-3 h-3 shrink-0" />
                                  <span>
                                    {slot.room || slot.classRoom || 'حجرة غير محددة'}
                                  </span>
                                </div>
                                {slot.subject && (
                                  <div className="text-[10px] text-slate-500 truncate">
                                    {slot.subject}
                                  </div>
                                )}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  openSlotEditor(day.dayOfWeek, period)
                                }
                                className="w-full min-h-[64px] rounded-xl border border-dashed border-slate-200 text-slate-400 hover:border-teal-600 hover:text-teal-700 hover:bg-slate-50 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span className="text-[11px]">حصة فراغ</span>
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="px-5 py-3 bg-slate-50/80 border-t border-slate-200 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span>
              يُطبّق هذا التوقيت مباشرة على تطبيق الهاتف الخاص بالأستاذ لمطابقة
              القسم والحجرة حسب الساعة الحالية.
            </span>
            <span>اضغط على أي خانة لإضافة حصة أو تعديل القسم والحجرة.</span>
          </div>
        </section>
      )}

      {/* SUB-TAB 3: SESSION SUBSTITUTIONS & FREE SLOTS */}
      {subTab === 'substitutions' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Compensation Form */}
            <form
              onSubmit={handleCreateSubstitution}
              className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4"
            >
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <ArrowLeftRight className="w-4 h-4 text-teal-700" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  تسجيل تعويض حصة لأستاذ
                </h3>
              </div>

              {subError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {subError}
                </div>
              )}
              {subSuccess && (
                <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs">
                  {subSuccess}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  سبب التعويض
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSubReasonType('absent_teacher')}
                    className={`h-10 px-3 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                      subReasonType === 'absent_teacher'
                        ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                        : 'bg-slate-50/70 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    غياب أستاذ آخر
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubReasonType('free_slot');
                      setSubAbsentTeacherId('');
                      setSubAbsentTeacherName('');
                    }}
                    className={`h-10 px-3 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                      subReasonType === 'free_slot'
                        ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                        : 'bg-slate-50/70 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    حصة فراغ في القسم
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    الأستاذ المعوِّض
                  </label>
                  <select
                    required
                    value={subTeacherId ? String(subTeacherId) : ''}
                    onChange={(e) => {
                      const nextId = e.target.value ? Number(e.target.value) : '';
                      setSubTeacherId(nextId);
                      const found = teachers.find((t) => t.id === nextId);
                      if (found && !subSubject) {
                        setSubSubject(found.subject || '');
                      }
                    }}
                    className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                  >
                    {teachers.length === 0 ? (
                      <option value="">لا يوجد أساتذة</option>
                    ) : (
                      teachers.map((t) => (
                        <option key={t.id} value={String(t.id)}>
                          {t.fullName}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    التاريخ (الأحد – الخميس)
                  </label>
                  <input
                    type="date"
                    required
                    value={subDate}
                    onChange={(e) => setSubDate(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 tabular-nums transition-all"
                  />
                </div>
              </div>

              {isWeekendDate(subDate) && (
                <p className="text-[11px] font-medium text-amber-700">
                  تنبيه: يوما الجمعة والسبت عطلة أسبوعية.
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    القسم الدراسي
                  </label>
                  <select
                    required
                    value={subClassId ? String(subClassId) : ''}
                    onChange={(e) => {
                      const cid = e.target.value ? Number(e.target.value) : '';
                      setSubClassId(cid);
                      const cls = classes.find((c) => c.id === cid);
                      if (cls && !subRoom) {
                        setSubRoom(cls.room || '');
                      }
                    }}
                    className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                  >
                    {classes.map((cls) => (
                      <option key={cls.id} value={String(cls.id)}>
                        {cls.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    الحصة الزمنية الجديدة
                  </label>
                  <select
                    required
                    value={subPeriod}
                    onChange={(e) => setSubPeriod(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 tabular-nums transition-all"
                  >
                    {PERIOD_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {subReasonType === 'absent_teacher' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      الأستاذ الغائب (من القائمة)
                    </label>
                    <select
                      value={subAbsentTeacherId ? String(subAbsentTeacherId) : ''}
                      onChange={(e) => {
                        const tid = e.target.value ? Number(e.target.value) : '';
                        setSubAbsentTeacherId(tid);
                        const t = teachers.find((x) => x.id === tid);
                        if (t) setSubAbsentTeacherName(t.fullName);
                      }}
                      className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                    >
                      <option value="">— اختر أو اكتب يدوياً —</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={String(t.id)}>
                          {t.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      اسم الأستاذ الغائب
                    </label>
                    <input
                      type="text"
                      required={subReasonType === 'absent_teacher'}
                      value={subAbsentTeacherName}
                      onChange={(e) => setSubAbsentTeacherName(e.target.value)}
                      placeholder="اسم الأستاذ الغائب"
                      className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    الحجرة
                  </label>
                  <input
                    type="text"
                    value={subRoom}
                    onChange={(e) => setSubRoom(e.target.value)}
                    placeholder="مثال: قاعة 04 / مخبر 1"
                    className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    المادة (اختياري)
                  </label>
                  <select
                    value={subSubject}
                    onChange={(e) => setSubSubject(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                  >
                    <option value="">— مادة الأستاذ —</option>
                    {MIDDLE_SCHOOL_SUBJECTS.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    تاريخ الحصة المعوّضة (اختياري)
                  </label>
                  <input
                    type="date"
                    value={subOriginalDate}
                    onChange={(e) => setSubOriginalDate(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 tabular-nums transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    توقيت الحصة الأصلية (اختياري)
                  </label>
                  <select
                    value={subOriginalPeriod}
                    onChange={(e) => setSubOriginalPeriod(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 tabular-nums transition-all"
                  >
                    <option value="">— غير محدد —</option>
                    {PERIOD_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ملاحظة (اختياري)
                </label>
                <input
                  type="text"
                  value={subNotes}
                  onChange={(e) => setSubNotes(e.target.value)}
                  placeholder="مثال: تعويض حصة الرياضيات في ساعة الفراغ..."
                  className="w-full h-10 px-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                />
              </div>

              <button
                type="submit"
                disabled={
                  savingSub || teachers.length === 0 || classes.length === 0
                }
                className="w-full h-11 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-all cursor-pointer disabled:opacity-60 active:scale-[0.985]"
              >
                {savingSub ? 'جاري تسجيل التعويض...' : 'حفظ تعويض الحصة'}
              </button>
            </form>

            {/* Class Free Slots & Occupied Teacher Slots Inspector */}
            <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    حصص الفراغ والحصص المبرمجة للأقسام ليوم{' '}
                    <span className="text-teal-700">
                      {formatArabicDate(subDate)}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    اضغط على أي «حصة فراغ» لتعبئتها تلقائياً في نموذج التعويض، أو
                    اضغط على حصة أستاذ لتعويضها عند غيابه.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => loadFreeSlots(subDate)}
                  disabled={loadingFreeSlots}
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      loadingFreeSlots ? 'animate-spin' : ''
                    }`}
                  />
                  <span>فحص التوقيت</span>
                </button>
              </div>

              <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                {isWeekendDate(subDate) ? (
                  <div className="p-10 text-center text-xs text-amber-700">
                    التاريخ المختار يوافق يوم عطلة أسبوعية (الجمعة أو السبت). اختر
                    يوماً بين الأحد والخميس.
                  </div>
                ) : loadingFreeSlots ? (
                  <div className="p-6 space-y-3">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-16 bg-slate-100 rounded-xl animate-pulse"
                      />
                    ))}
                  </div>
                ) : freeSlotsData.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    لا توجد أقسام متاحة للفحص.
                  </div>
                ) : (
                  freeSlotsData.map((cls) => (
                    <div key={cls.classId} className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900">
                          {cls.className}{' '}
                          <span className="font-normal text-slate-500">
                            · {cls.gradeLevel}
                            {cls.defaultRoom ? ` · ${cls.defaultRoom}` : ''}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-teal-700 tabular-nums">
                          {cls.freePeriods.length} حصص فراغ
                        </span>
                      </div>

                      {cls.freePeriods.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-500 ml-1">
                            فراغ:
                          </span>
                          {cls.freePeriods.map((fp) => (
                            <button
                              key={fp}
                              type="button"
                              onClick={() =>
                                handleSelectFreePeriodQuick(cls, fp)
                              }
                              className="px-2.5 py-1 text-[11px] font-medium rounded-lg bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100 cursor-pointer tabular-nums"
                              dir="ltr"
                            >
                              {fp}
                            </button>
                          ))}
                        </div>
                      )}

                      {cls.occupiedSlots.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-500 ml-1">
                            مبرمجة:
                          </span>
                          {cls.occupiedSlots.map((occ) => (
                            <button
                              key={`${occ.period}-${occ.teacherId}`}
                              type="button"
                              onClick={() =>
                                handleSelectOccupiedSlotForAbsence(cls, occ)
                              }
                              className="px-2.5 py-1 text-[11px] rounded-lg bg-slate-50 text-slate-700 border border-slate-200 hover:border-amber-400 hover:bg-amber-50/50 cursor-pointer tabular-nums"
                              title="اضغط لاختيار هذه الحصة لتعويض الأستاذ عند غيابه"
                            >
                              <span dir="ltr" className="font-semibold">
                                {occ.period}
                              </span>{' '}
                              · {occ.teacherName}
                              {occ.isSubstitution ? ' (معوّضة)' : ''}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Substitutions Log Table */}
          <section className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  سجل تعويض الحصص المجدولة
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  تظهر هذه الحصص تلقائياً في تطبيق هاتف الأستاذ المعوِّض عند حلول
                  توقيتها.
                </p>
              </div>
              <button
                type="button"
                onClick={loadSubstitutions}
                disabled={loadingSubs}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingSubs ? 'animate-spin' : ''}`}
                />
                <span>تحديث</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold text-slate-500">
                    <th className="py-3 px-4">التاريخ والحصة</th>
                    <th className="py-3 px-4">الأستاذ المعوِّض</th>
                    <th className="py-3 px-4">القسم والحجرة</th>
                    <th className="py-3 px-4">نوع التعويض</th>
                    <th className="py-3 px-4">تفاصيل / ملاحظات</th>
                    <th className="py-3 px-4 text-left">إلغاء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {substitutions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-xs text-slate-500"
                      >
                        لا توجد حصص تعويض مسجلة بعد.
                      </td>
                    </tr>
                  ) : (
                    substitutions.map((sub) => (
                      <tr key={sub.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 text-xs tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {formatArabicDate(sub.date)}
                          </div>
                          <div className="text-slate-500" dir="ltr">
                            {sub.period}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs sm:text-sm font-semibold text-slate-900">
                          {sub.substituteTeacherName}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-semibold text-slate-900">
                            {sub.className}
                          </div>
                          <div className="text-slate-500">
                            {sub.room || 'حجرة غير محددة'}
                            {sub.subject ? ` · ${sub.subject}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium">
                          {sub.reasonType === 'absent_teacher' ? (
                            <span className="text-amber-800">
                              غياب أستاذ آخر: {sub.absentTeacherName}
                            </span>
                          ) : (
                            <span className="text-teal-800">
                              حصة فراغ في توقيت القسم
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {sub.originalDate || sub.originalPeriod ? (
                            <div className="tabular-nums text-slate-700">
                              عن حصة:{' '}
                              {sub.originalDate
                                ? formatArabicDate(sub.originalDate)
                                : ''}{' '}
                              {sub.originalPeriod}
                            </div>
                          ) : null}
                          {sub.notes && (
                            <div className="text-slate-500 truncate max-w-[200px]">
                              {sub.notes}
                            </div>
                          )}
                          {!sub.originalDate &&
                            !sub.originalPeriod &&
                            !sub.notes &&
                            '—'}
                        </td>
                        <td className="py-3 px-4 text-left">
                          {confirmDeleteSubId === sub.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteSubstitution(sub.id)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                              >
                                تأكيد
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSubId(null)}
                                className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                              >
                                تراجع
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSubId(sub.id)}
                              className="p-2 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-xl cursor-pointer"
                              title="إلغاء التعويض"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Timetable Slot Editor Modal */}
      {slotModalOpen && selectedScheduleTeacher && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5 shadow-xl animate-modal-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  تعيين حصة في التوقيت الأسبوعي
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {selectedScheduleTeacher.fullName} ·{' '}
                  {
                    SCHOOL_WEEK_DAYS.find((d) => d.dayOfWeek === slotDayOfWeek)
                      ?.label
                  }{' '}
                  · <span dir="ltr">{slotPeriod}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSlotModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {slotError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                {slotError}
              </div>
            )}

            <form onSubmit={handleSaveSlot} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  القسم الدراسي
                </label>
                <select
                  required
                  value={slotClassId ? String(slotClassId) : ''}
                  onChange={(e) => {
                    const nextId = e.target.value ? Number(e.target.value) : '';
                    setSlotClassId(nextId);
                    const cls = classes.find((c) => c.id === nextId);
                    if (cls && cls.room) {
                      setSlotRoom(cls.room);
                    }
                  }}
                  className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                >
                  {classes.map((cls) => {
                    const conflict = slotConflictMapForSelectedSlot.get(cls.id);
                    return (
                      <option
                        key={cls.id}
                        value={String(cls.id)}
                        disabled={Boolean(conflict)}
                      >
                        {cls.name} ({cls.gradeLevel})
                        {conflict
                          ? ` — محجوز للأستاذ ${conflict.teacherName}`
                          : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  الحجرة / القاعة في هذا التوقيت
                </label>
                <input
                  type="text"
                  required
                  value={slotRoom}
                  onChange={(e) => setSlotRoom(e.target.value)}
                  placeholder="مثال: قاعة 04 / مخبر الفيزياء / ورشة الإعلام الآلي"
                  className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  المادة الدراسية
                </label>
                <select
                  value={slotSubject}
                  onChange={(e) => setSlotSubject(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
                >
                  <option value="">— مادة الأستاذ الافتراضية —</option>
                  {slotSubject &&
                    !MIDDLE_SCHOOL_SUBJECTS.includes(slotSubject) && (
                      <option value={slotSubject}>{slotSubject}</option>
                    )}
                  {MIDDLE_SCHOOL_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                {slotExistingId ? (
                  <button
                    type="button"
                    onClick={() =>
                      handleDeleteSlot(
                        selectedScheduleTeacher.id,
                        slotExistingId
                      )
                    }
                    className="h-10 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-xl cursor-pointer flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>تفريغ الحصة</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSlotModalOpen(false)}
                    className="h-10 px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={savingSlot}
                    className="h-10 px-5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer disabled:opacity-60 active:scale-[0.985]"
                  >
                    {savingSlot ? 'جاري الحفظ...' : 'حفظ الحصة'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Teacher Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl animate-modal-in">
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
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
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
                  className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 transition-all"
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
                    className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 text-left transition-all"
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
                  className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 transition-all"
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
                  <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5">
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
                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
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
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required={!editingTeacher}
                    minLength={4}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full h-10 pr-3 pl-10 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 text-left transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={
                      showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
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
                  className="h-10 px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer disabled:opacity-60 active:scale-[0.985]"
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
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl animate-modal-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-teal-700" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  ربط تطبيق هاتف الأساتذة والتوقيت الأسبوعي (API)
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
              تُرسل جميع طلبات تطبيق الهاتف بالجلسة{' '}
              <span dir="ltr" className="font-mono-num">
                Authorization: Bearer &lt;token&gt;
              </span>{' '}
              لتحديد القسم والحجرة المتطابقة تلقائياً مع ساعة الهاتف والتوقيت
              الأسبوعي، بما في ذلك حصص التعويض.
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
                  تسجيل دخول الأستاذ والحصول على token
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-teal-700 font-semibold">
                  GET /api/teacher/active-slot
                </span>
                <span className="text-slate-500 font-sans" dir="rtl">
                  مطابقة وقت الهاتف بالحصة والقسم والحجرة
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-800 font-semibold">
                  GET /api/teacher/schedule
                </span>
                <span className="text-slate-500 font-sans" dir="rtl">
                  التوقيت الأسبوعي الكامل للأستاذ
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-800 font-semibold">
                  GET /api/schedule/free-slots
                </span>
                <span className="text-slate-500 font-sans" dir="rtl">
                  حصص الفراغ وحصص الأساتذة المتاحة للتعويض
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-teal-700 font-semibold">
                  POST /api/substitutions
                </span>
                <span className="text-slate-500 font-sans" dir="rtl">
                  تسجيل تعويض حصة (غياب أستاذ أو حصة فراغ)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-teal-700 font-semibold">
                  POST /api/attendance/session
                </span>
                <span className="text-slate-500 font-sans" dir="rtl">
                  إرسال وحفظ الغيابات في القاعدة
                </span>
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
                className="h-10 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer flex items-center gap-1.5 active:scale-[0.985]"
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
