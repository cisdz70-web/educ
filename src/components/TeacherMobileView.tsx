import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  DoorOpen,
  LogOut,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AccountProfile,
  AttendanceSessionInfo,
  AttendanceStatus,
  ClassFreeSlotInfo,
  ClassItem,
  ResolvedTeacherSlot,
  RosterEntry,
  SessionSubstitutionItem,
  TeacherActiveSlotResponse,
  TeacherScheduleSlotItem,
} from '../types.ts';
import {
  apiRequest,
  formatArabicDate,
  getDefaultSchoolDate,
  isWeekendDate,
  PERIOD_OPTIONS,
  STATUS_LABELS,
} from '../lib/api.ts';
import {
  getDayLabelAr,
  getLocalPhoneDateTime,
  SCHOOL_WEEK_DAYS,
} from '../lib/schedule-utils.ts';

interface TeacherMobileViewProps {
  account: AccountProfile;
  onSignOut: () => void;
}

type MobileTab = 'now' | 'schedule' | 'compensate';

const TIME_STATUS_LABELS: Record<
  TeacherActiveSlotResponse['timeStatus'],
  string
> = {
  in_period: 'حصة جارية الآن حسب ساعة الهاتف',
  break: 'فترة استراحة بين الحصص',
  before_hours: 'قبل بداية التوقيت المدرسي (08:00)',
  after_hours: 'بعد نهاية التوقيت المدرسي (16:30)',
  weekend: 'عطلة أسبوعية (الجمعة والسبت)',
};

export function TeacherMobileView({
  account,
  onSignOut,
}: TeacherMobileViewProps) {
  const [tab, setTab] = useState<MobileTab>('now');

  // Phone local date/time synced every 30s
  const [phoneClock, setPhoneClock] = useState(() => getLocalPhoneDateTime());
  const [activeInfo, setActiveInfo] =
    useState<TeacherActiveSlotResponse | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<ResolvedTeacherSlot | null>(
    null
  );
  const [loadingSync, setLoadingSync] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Roster state for selected/active slot
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [existingSession, setExistingSession] =
    useState<AttendanceSessionInfo | null>(null);
  const [sessionNotes, setSessionNotes] = useState('');
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [savingSession, setSavingSession] = useState(false);
  const [sessionFeedback, setSessionFeedback] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  // Weekly schedule & substitutions
  const [weeklySlots, setWeeklySlots] = useState<TeacherScheduleSlotItem[]>([]);
  const [mySubstitutions, setMySubstitutions] = useState<
    SessionSubstitutionItem[]
  >([]);
  const [allClasses, setAllClasses] = useState<ClassItem[]>([]);
  const [loadingSchedule, setLoadingSchedule] = useState(false);

  // Compensate form state
  const [compDate, setCompDate] = useState<string>(() => getDefaultSchoolDate());
  const [compReasonType, setCompReasonType] = useState<
    'absent_teacher' | 'free_slot'
  >('free_slot');
  const [compClassId, setCompClassId] = useState<number | ''>('');
  const [compPeriod, setCompPeriod] = useState<string>(PERIOD_OPTIONS[0]);
  const [compRoom, setCompRoom] = useState('');
  const [compAbsentTeacherName, setCompAbsentTeacherName] = useState('');
  const [compOriginalDate, setCompOriginalDate] = useState('');
  const [compOriginalPeriod, setCompOriginalPeriod] = useState('');
  const [compNotes, setCompNotes] = useState('');
  const [freeSlots, setFreeSlots] = useState<ClassFreeSlotInfo[]>([]);
  const [loadingFreeSlots, setLoadingFreeSlots] = useState(false);
  const [savingComp, setSavingComp] = useState(false);
  const [compError, setCompError] = useState<string | null>(null);
  const [compSuccess, setCompSuccess] = useState<string | null>(null);
  const [confirmCancelSubId, setConfirmCancelSubId] = useState<number | null>(
    null
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setPhoneClock(getLocalPhoneDateTime());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  const syncWithPhoneTime = useCallback(
    async (overrideClock?: { date: string; time: string }) => {
      const clock = overrideClock || getLocalPhoneDateTime();
      setPhoneClock(clock);
      setLoadingSync(true);
      setSyncError(null);
      try {
        const params = new URLSearchParams({
          date: clock.date,
          time: clock.time,
        });
        const res = await apiRequest<TeacherActiveSlotResponse>(
          `/api/teacher/active-slot?${params.toString()}`
        );
        setActiveInfo(res);
        setSelectedSlot((prev) => {
          if (res.activeSlot) return res.activeSlot;
          if (
            prev &&
            res.todaySlots.some(
              (s) => s.classId === prev.classId && s.period === prev.period
            )
          ) {
            return (
              res.todaySlots.find(
                (s) => s.classId === prev.classId && s.period === prev.period
              ) || null
            );
          }
          return res.todaySlots[0] || null;
        });
      } catch (err: any) {
        setSyncError(err.message || 'تعذر مزامنة التوقيت مع ساعة الهاتف.');
      } finally {
        setLoadingSync(false);
      }
    },
    []
  );

  const loadWeeklySchedule = useCallback(async () => {
    setLoadingSchedule(true);
    try {
      const [schedRes, classesRes] = await Promise.all([
        apiRequest<{
          slots: TeacherScheduleSlotItem[];
          substitutions: SessionSubstitutionItem[];
        }>('/api/teacher/schedule'),
        apiRequest<{ classes: ClassItem[] }>('/api/classes'),
      ]);
      setWeeklySlots(schedRes.slots);
      setMySubstitutions(schedRes.substitutions);
      setAllClasses(classesRes.classes);
    } catch {
      // handled gracefully
    } finally {
      setLoadingSchedule(false);
    }
  }, []);

  const loadFreeSlotsForCompDate = useCallback(async (targetDate: string) => {
    if (!targetDate) return;
    setLoadingFreeSlots(true);
    try {
      const res = await apiRequest<{ classes: ClassFreeSlotInfo[] }>(
        `/api/schedule/free-slots?date=${encodeURIComponent(targetDate)}`
      );
      setFreeSlots(res.classes);
      if (res.classes.length > 0) {
        setCompClassId((prev) => {
          if (prev !== '') return prev;
          setCompRoom(res.classes[0].defaultRoom || '');
          return res.classes[0].classId;
        });
      }
    } catch {
      setFreeSlots([]);
    } finally {
      setLoadingFreeSlots(false);
    }
  }, []);

  useEffect(() => {
    syncWithPhoneTime();
    loadWeeklySchedule();
  }, [syncWithPhoneTime, loadWeeklySchedule]);

  useEffect(() => {
    loadFreeSlotsForCompDate(compDate);
  }, [compDate, loadFreeSlotsForCompDate]);

  const loadSlotRoster = useCallback(async (slot: ResolvedTeacherSlot) => {
    setLoadingRoster(true);
    setSessionError(null);
    setSessionFeedback(null);
    try {
      const params = new URLSearchParams({
        classId: String(slot.classId),
        date: slot.date,
        period: slot.period,
      });
      const res = await apiRequest<{
        session: AttendanceSessionInfo | null;
        roster: RosterEntry[];
      }>(`/api/attendance/session?${params.toString()}`);
      setRoster(res.roster);
      setExistingSession(res.session);
      setSessionNotes(res.session?.notes || slot.notes || '');
    } catch (err: any) {
      setSessionError(err.message || 'تعذر جلب قائمة تلاميذ الحصة.');
    } finally {
      setLoadingRoster(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSlot) {
      loadSlotRoster(selectedSlot);
    } else {
      setRoster([]);
      setExistingSession(null);
    }
  }, [selectedSlot, loadSlotRoster]);

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let excused = 0;
    for (const r of roster) {
      if (r.status === 'present') present += 1;
      else if (r.status === 'absent') absent += 1;
      else if (r.status === 'late') late += 1;
      else if (r.status === 'excused') excused += 1;
    }
    return { total: roster.length, present, absent, late, excused };
  }, [roster]);

  const toggleStudentMark = (studentId: number, mark: 'absent' | 'late') => {
    setSessionFeedback(null);
    setRoster((prev) =>
      prev.map((entry) => {
        if (entry.student.id !== studentId) return entry;
        if (entry.status === 'excused') return entry;
        const nextStatus: AttendanceStatus =
          entry.status === mark ? 'present' : mark;
        return { ...entry, status: nextStatus };
      })
    );
  };

  const handleSubmitRollCall = async () => {
    if (!selectedSlot) return;
    setSavingSession(true);
    setSessionError(null);
    setSessionFeedback(null);
    try {
      const extraSubNote =
        selectedSlot.isSubstitution && !sessionNotes.trim()
          ? selectedSlot.reasonType === 'absent_teacher'
            ? `تعويض حصة الأستاذ الغائب: ${selectedSlot.absentTeacherName}`
            : `تعويض حصة في وقت الفراغ${
                selectedSlot.originalDate
                  ? ` (عن ${selectedSlot.originalDate})`
                  : ''
              }`
          : sessionNotes.trim();

      await apiRequest('/api/attendance/session', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedSlot.classId,
          date: selectedSlot.date,
          period: selectedSlot.period,
          subject: selectedSlot.subject || account.subject || '',
          notes: extraSubNote,
          entries: roster
            .filter((e) => e.status !== 'present')
            .map((e) => ({
              studentId: e.student.id,
              status: e.status,
              justification: e.status === 'excused' ? e.justification : '',
            })),
        }),
      });
      setSessionFeedback(
        `تم حفظ مناداة قسم ${selectedSlot.className} (${selectedSlot.period}) بنجاح.`
      );
      await Promise.all([
        loadSlotRoster(selectedSlot),
        syncWithPhoneTime(phoneClock),
      ]);
    } catch (err: any) {
      setSessionError(err.message || 'تعذر حفظ ورقة الغيابات.');
    } finally {
      setSavingSession(false);
    }
  };

  const handleCreateCompensation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compClassId || !compDate || !compPeriod) {
      setCompError('يرجى تحديد القسم والتاريخ والحصة.');
      return;
    }
    setSavingComp(true);
    setCompError(null);
    setCompSuccess(null);
    try {
      await apiRequest('/api/substitutions', {
        method: 'POST',
        body: JSON.stringify({
          classId: Number(compClassId),
          date: compDate,
          period: compPeriod,
          room: compRoom.trim(),
          subject: account.subject || '',
          reasonType: compReasonType,
          absentTeacherName:
            compReasonType === 'absent_teacher'
              ? compAbsentTeacherName.trim()
              : '',
          originalDate: compOriginalDate.trim(),
          originalPeriod: compOriginalPeriod.trim(),
          notes: compNotes.trim(),
        }),
      });
      setCompSuccess('تم تسجيل تعويض الحصة وربطه بتوقيتك على الهاتف.');
      setCompNotes('');
      await Promise.all([
        syncWithPhoneTime(),
        loadWeeklySchedule(),
        loadFreeSlotsForCompDate(compDate),
      ]);
    } catch (err: any) {
      setCompError(err.message || 'تعذر تسجيل تعويض الحصة.');
    } finally {
      setSavingComp(false);
    }
  };

  const handleCancelCompensation = async (id: number) => {
    try {
      await apiRequest(`/api/substitutions/${id}`, { method: 'DELETE' });
      setConfirmCancelSubId(null);
      await Promise.all([
        syncWithPhoneTime(),
        loadWeeklySchedule(),
        loadFreeSlotsForCompDate(compDate),
      ]);
    } catch (err: any) {
      setCompError(err.message || 'تعذر إلغاء التعويض.');
    }
  };

  const isViewingMatchedCurrent = Boolean(
    activeInfo?.activeSlot &&
      selectedSlot &&
      activeInfo.activeSlot.classId === selectedSlot.classId &&
      activeInfo.activeSlot.period === selectedSlot.period
  );

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col pb-20 md:pb-8">
      {/* Sleek Mobile / Desktop Top App Bar (56px) */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 h-14 px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0 shadow-[0_2px_6px_rgba(15,118,110,0.24)]">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M9 11l3 3L22 4" />
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold text-slate-900 whitespace-nowrap">
                حاضر
              </span>
              <span className="text-slate-300 hidden sm:inline">|</span>
              <span className="text-xs font-medium text-slate-600 truncate">
                {account.fullName}
                {account.subject ? ` · ${account.subject}` : ''}
              </span>
            </div>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('now')}
            className={`px-3.5 py-1.5 rounded-lg cursor-pointer whitespace-nowrap transition-all ${
              tab === 'now'
                ? 'bg-white text-teal-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            الحصة الحالية
          </button>
          <button
            type="button"
            onClick={() => setTab('schedule')}
            className={`px-3.5 py-1.5 rounded-lg cursor-pointer whitespace-nowrap transition-all ${
              tab === 'schedule'
                ? 'bg-white text-teal-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            التوقيت الأسبوعي
          </button>
          <button
            type="button"
            onClick={() => setTab('compensate')}
            className={`px-3.5 py-1.5 rounded-lg cursor-pointer whitespace-nowrap transition-all ${
              tab === 'compensate'
                ? 'bg-white text-teal-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            تعويض حصة
          </button>
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => syncWithPhoneTime()}
            disabled={loadingSync}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 hover:text-teal-700 hover:bg-slate-100 rounded-xl cursor-pointer transition-colors"
            title="مزامنة الوقت من الهاتف"
            aria-label="مزامنة الوقت من الهاتف"
          >
            <RefreshCw
              className={`w-4 h-4 ${loadingSync ? 'animate-spin' : ''}`}
            />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-2.5 flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">خروج</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-4 space-y-4 animate-panel-in">
        {/* Phone Time Sync Bar */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              <span>توقيت الهاتف:</span>
              <strong className="text-slate-900 font-mono-num" dir="ltr">
                {phoneClock.time}
              </strong>
              <span>·</span>
              <span>
                {activeInfo ? getDayLabelAr(activeInfo.dayOfWeek) : ''}{' '}
                {formatArabicDate(phoneClock.date)}
              </span>
            </div>
            <div className="text-xs font-semibold text-slate-900">
              {activeInfo
                ? TIME_STATUS_LABELS[activeInfo.timeStatus]
                : 'جاري مطابقة ساعة الهاتف...'}
              {activeInfo?.matchedPeriod && (
                <>
                  {' '}
                  ·{' '}
                  <span dir="ltr" className="text-teal-700 tabular-nums">
                    {activeInfo.matchedPeriod}
                  </span>
                </>
              )}
              {!activeInfo?.matchedPeriod && activeInfo?.nextPeriod && (
                <>
                  {' '}
                  · الحصة القادمة:{' '}
                  <span dir="ltr" className="text-teal-700 tabular-nums">
                    {activeInfo.nextPeriod}
                  </span>
                </>
              )}
            </div>
          </div>

          {activeInfo?.activeSlot && !isViewingMatchedCurrent && (
            <button
              type="button"
              onClick={() => setSelectedSlot(activeInfo.activeSlot)}
              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer whitespace-nowrap active:scale-[0.985]"
            >
              العودة لحصة التوقيت الحالي ({activeInfo.activeSlot.className})
            </button>
          )}
        </div>

        {syncError && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {syncError}
          </div>
        )}

        {/* TAB 1: CURRENT SLOT & ROLL CALL */}
        {tab === 'now' && (
          <div className="space-y-4">
            {/* Today's Timetable Switcher Strip */}
            {activeInfo && activeInfo.todaySlots.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {activeInfo.todaySlots.map((slot) => {
                  const isCurrentNow =
                    activeInfo.matchedPeriod === slot.period;
                  const isSelected =
                    selectedSlot?.classId === slot.classId &&
                    selectedSlot?.period === slot.period;

                  return (
                    <button
                      key={`${slot.classId}-${slot.period}`}
                      type="button"
                      onClick={() => setSelectedSlot(slot)}
                      className={`min-h-[50px] px-3.5 py-2 rounded-xl border text-right shrink-0 transition-all cursor-pointer active:scale-[0.985] ${
                        isSelected
                          ? 'bg-teal-700 text-white border-teal-700 shadow-[0_2px_8px_rgba(15,118,110,0.22)]'
                          : 'bg-white text-slate-800 border-slate-200/80 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-bold flex items-center gap-1.5 whitespace-nowrap">
                        <span>{slot.className}</span>
                        <span>·</span>
                        <span className="font-normal opacity-90">
                          {slot.room || '—'}
                        </span>
                      </div>
                      <div
                        className={`text-[11px] tabular-nums mt-0.5 ${
                          isSelected ? 'text-teal-50' : 'text-slate-500'
                        }`}
                      >
                        <span dir="ltr">{slot.period}</span>
                        {isCurrentNow ? ' · الآن' : ''}
                        {slot.isSubstitution ? ' · تعويض' : ''}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {!selectedSlot ? (
              <div className="bg-white border border-slate-200/80 rounded-2xl p-8 text-center shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                  <CalendarClock className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    لا توجد حصة مبرمجة في التوقيت الحالي
                  </h2>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    لم يتم العثور على حصة مطابقة لتوقيت هاتفك الآن. يمكنك مراجعة
                    التوقيت الأسبوعي الكامل أو تسجيل تعويض حصة عند غياب أستاذ أو
                    في حصة فراغ.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setTab('schedule')}
                    className="min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                  >
                    عرض التوقيت الأسبوعي
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('compensate')}
                    className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer active:scale-[0.985]"
                  >
                    تسجيل تعويض حصة
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
                {/* Active Class + Room Header */}
                <div className="p-4 sm:p-5 border-b border-slate-100 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
                        <span dir="ltr" className="font-semibold text-teal-700">
                          {selectedSlot.period}
                        </span>
                        <span>·</span>
                        <span>{selectedSlot.gradeLevel}</span>
                        {selectedSlot.isSubstitution && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-amber-700">
                              {selectedSlot.reasonType === 'absent_teacher'
                                ? `تعويض غياب: ${selectedSlot.absentTeacherName}`
                                : 'تعويض في حصة فراغ'}
                            </span>
                          </>
                        )}
                      </div>
                      <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 mt-1">
                        {selectedSlot.className}
                      </h1>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200/80 px-3 py-2 rounded-xl">
                      <DoorOpen className="w-4 h-4 text-teal-700 shrink-0" />
                      <span>
                        {selectedSlot.room || 'حجرة غير محددة'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1 tabular-nums">
                    <div>
                      الحضور: <strong className="text-teal-700">{counts.present}</strong>{' '}
                      · غائب: <strong className="text-rose-700">{counts.absent}</strong>{' '}
                      · متأخر:{' '}
                      <strong className="text-amber-700">{counts.late}</strong>{' '}
                      {counts.excused > 0 && (
                        <>
                          · مبرر:{' '}
                          <strong className="text-sky-700">
                            {counts.excused}
                          </strong>
                        </>
                      )}
                    </div>
                    {existingSession && (
                      <span className="text-teal-700 font-medium">
                        تم تسجيل هذه الحصة مسبقاً (يمكن التعديل)
                      </span>
                    )}
                  </div>
                </div>

                {sessionError && (
                  <div className="m-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                    {sessionError}
                  </div>
                )}
                {sessionFeedback && (
                  <div className="m-4 p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                    <span>{sessionFeedback}</span>
                  </div>
                )}

                {/* Touch-Friendly Student Roll-Call Rows */}
                <div className="divide-y divide-slate-100">
                  {loadingRoster ? (
                    <div className="p-5 space-y-3">
                      {[1, 2, 3, 4].map((i) => (
                        <div
                          key={i}
                          className="h-14 bg-slate-100 rounded-xl animate-pulse"
                        />
                      ))}
                    </div>
                  ) : roster.length === 0 ? (
                    <div className="p-10 text-center text-xs text-slate-500">
                      <Users className="w-6 h-6 text-slate-300 mx-auto mb-2" />
                      لا يوجد تلاميذ مسجلون في هذا القسم.
                    </div>
                  ) : (
                    roster.map((entry) => (
                      <div
                        key={entry.student.id}
                        className={`p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                          entry.status === 'absent'
                            ? 'bg-rose-50/45'
                            : entry.status === 'late'
                            ? 'bg-amber-50/35'
                            : entry.status === 'excused'
                            ? 'bg-sky-50/35'
                            : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900">
                            {entry.student.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            <span className="font-mono-num">
                              {entry.student.studentCode}
                            </span>
                            {entry.status === 'excused'
                              ? ` · مبرر: ${
                                  entry.justification || 'معتمد من لوحة التحكم'
                                }`
                              : entry.status === 'present'
                              ? ' · حاضر تلقائياً'
                              : ` · ${STATUS_LABELS[entry.status]}`}
                          </div>
                        </div>

                        {entry.status === 'excused' ? (
                          <span className="text-xs font-semibold text-sky-800 px-2 py-1">
                            مبرر (لوحة التحكم)
                          </span>
                        ) : (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                toggleStudentMark(entry.student.id, 'absent')
                              }
                              className={`min-h-[44px] min-w-[76px] px-3.5 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer active:scale-[0.97] ${
                                entry.status === 'absent'
                                  ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              غائب
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                toggleStudentMark(entry.student.id, 'late')
                              }
                              className={`min-h-[44px] min-w-[76px] px-3.5 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer active:scale-[0.97] ${
                                entry.status === 'late'
                                  ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              متأخر
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Notes & Save Footer */}
                {roster.length > 0 && (
                  <div className="p-4 sm:px-5 bg-slate-50/80 border-t border-slate-200 space-y-3">
                    <input
                      type="text"
                      value={sessionNotes}
                      onChange={(e) => setSessionNotes(e.target.value)}
                      placeholder="ملاحظة الحصة (اختياري)..."
                      className="w-full h-11 px-3.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                    />
                    <button
                      type="button"
                      onClick={handleSubmitRollCall}
                      disabled={savingSession || loadingRoster}
                      className="w-full min-h-[48px] px-5 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-all cursor-pointer disabled:opacity-60 shadow-[0_2px_6px_rgba(15,118,110,0.22)] active:scale-[0.99]"
                    >
                      {savingSession
                        ? 'جاري إرسال الورقة...'
                        : 'حفظ وإرسال ورقة الحضور'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: WEEKLY SCHEDULE VIEW */}
        {tab === 'schedule' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  التوقيت الأسبوعي للأستاذ
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  الأقسام والحجرات المبرمجة لكل حصة من الأحد إلى الخميس
                </p>
              </div>
              <button
                type="button"
                onClick={loadWeeklySchedule}
                disabled={loadingSchedule}
                className="min-h-[40px] px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    loadingSchedule ? 'animate-spin' : ''
                  }`}
                />
                <span>تحديث</span>
              </button>
            </div>

            {weeklySlots.length === 0 ? (
              <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-500">
                لم يُضف لك التوقيت الأسبوعي بعد من لوحة إدارة المتوسطة.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {SCHOOL_WEEK_DAYS.map((day) => {
                  const daySlots = weeklySlots.filter(
                    (s) => s.dayOfWeek === day.dayOfWeek
                  );
                  return (
                    <div
                      key={day.dayOfWeek}
                      className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden"
                    >
                      <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-900">
                        <span>{day.label}</span>
                        <span className="text-slate-500 font-medium tabular-nums">
                          {daySlots.length} حصص
                        </span>
                      </div>
                      {daySlots.length === 0 ? (
                        <div className="p-4 text-xs text-slate-400">
                          لا توجد حصص مبرمجة في هذا اليوم
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {daySlots.map((slot) => (
                            <div
                              key={slot.id}
                              className="p-3.5 flex items-center justify-between gap-3 text-xs"
                            >
                              <div>
                                <div className="font-bold text-slate-900">
                                  {slot.className}
                                </div>
                                <div className="text-slate-500 mt-0.5 flex items-center gap-1.5">
                                  <DoorOpen className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                                  <span>
                                    {slot.room || slot.classRoom || '—'}
                                  </span>
                                </div>
                              </div>
                              <div
                                className="font-semibold text-teal-800 tabular-nums shrink-0"
                                dir="ltr"
                              >
                                {slot.period}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: COMPENSATE SESSION (ABSENT TEACHER OR FREE SLOT) */}
        {tab === 'compensate' && (
          <div className="space-y-4">
            <form
              onSubmit={handleCreateCompensation}
              className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4"
            >
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <ArrowLeftRight className="w-4 h-4 text-teal-700" />
                <h2 className="font-display text-sm font-bold text-slate-900">
                  تعويض حصة (غياب أستاذ آخر أو حصة فراغ في توقيت القسم)
                </h2>
              </div>

              {compError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {compError}
                </div>
              )}
              {compSuccess && (
                <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs">
                  {compSuccess}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCompReasonType('free_slot');
                    setCompAbsentTeacherName('');
                  }}
                  className={`min-h-[44px] px-3 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                    compReasonType === 'free_slot'
                      ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  حصة فراغ في توقيت القسم
                </button>
                <button
                  type="button"
                  onClick={() => setCompReasonType('absent_teacher')}
                  className={`min-h-[44px] px-3 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                    compReasonType === 'absent_teacher'
                      ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  تعويض غياب أستاذ آخر
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    التاريخ
                  </label>
                  <input
                    type="date"
                    required
                    value={compDate}
                    onChange={(e) => setCompDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-xs bg-slate-50/80 border border-slate-200 rounded-xl tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    الحصة الزمنية الجديدة
                  </label>
                  <select
                    required
                    value={compPeriod}
                    onChange={(e) => setCompPeriod(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-xs bg-slate-50/80 border border-slate-200 rounded-xl tabular-nums"
                  >
                    {PERIOD_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isWeekendDate(compDate) && (
                <p className="text-xs text-amber-700">
                  تنبيه: يوما الجمعة والسبت عطلة أسبوعية.
                </p>
              )}

              {!isWeekendDate(compDate) && freeSlots.length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>
                      اختر سريعاً من توقيت {formatArabicDate(compDate)}:
                    </span>
                    {loadingFreeSlots && (
                      <span className="text-slate-400">جاري الفحص...</span>
                    )}
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {freeSlots.map((cls) => (
                      <div key={cls.classId} className="text-xs space-y-1">
                        <div className="font-semibold text-slate-800">
                          {cls.className}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {compReasonType === 'free_slot'
                            ? cls.freePeriods.map((fp) => (
                                <button
                                  key={fp}
                                  type="button"
                                  onClick={() => {
                                    setCompClassId(cls.classId);
                                    setCompPeriod(fp);
                                    setCompRoom(cls.defaultRoom || '');
                                  }}
                                  className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-white border border-teal-200 text-teal-800 hover:bg-teal-50 cursor-pointer tabular-nums"
                                  dir="ltr"
                                >
                                  فراغ: {fp}
                                </button>
                              ))
                            : cls.occupiedSlots
                                .filter((occ) => occ.teacherId !== account.id)
                                .map((occ) => (
                                  <button
                                    key={`${occ.period}-${occ.teacherId}`}
                                    type="button"
                                    onClick={() => {
                                      setCompClassId(cls.classId);
                                      setCompPeriod(occ.period);
                                      setCompRoom(
                                        occ.room || cls.defaultRoom || ''
                                      );
                                      setCompAbsentTeacherName(occ.teacherName);
                                    }}
                                    className="px-2.5 py-1.5 text-[11px] rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-amber-400 cursor-pointer tabular-nums"
                                  >
                                    <span dir="ltr">{occ.period}</span> ·{' '}
                                    {occ.teacherName}
                                  </button>
                                ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    القسم الدراسي
                  </label>
                  <select
                    required
                    value={compClassId ? String(compClassId) : ''}
                    onChange={(e) => {
                      const cid = e.target.value ? Number(e.target.value) : '';
                      setCompClassId(cid);
                      const found = allClasses.find((c) => c.id === cid);
                      if (found && found.room) setCompRoom(found.room);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 text-xs bg-slate-50/80 border border-slate-200 rounded-xl"
                  >
                    {allClasses.map((cls) => (
                      <option key={cls.id} value={String(cls.id)}>
                        {cls.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    الحجرة
                  </label>
                  <input
                    type="text"
                    value={compRoom}
                    onChange={(e) => setCompRoom(e.target.value)}
                    placeholder="مثال: قاعة 04"
                    className="w-full min-h-[44px] px-3 py-2 text-xs bg-slate-50/80 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {compReasonType === 'absent_teacher' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    اسم الأستاذ الغائب
                  </label>
                  <input
                    type="text"
                    required
                    value={compAbsentTeacherName}
                    onChange={(e) => setCompAbsentTeacherName(e.target.value)}
                    placeholder="اكتب اسم الأستاذ الغائب..."
                    className="w-full min-h-[44px] px-3 py-2 text-xs bg-slate-50/80 border border-slate-200 rounded-xl"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      تاريخ الحصة الأصلية المعوّضة (اختياري)
                    </label>
                    <input
                      type="date"
                      value={compOriginalDate}
                      onChange={(e) => setCompOriginalDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-xs bg-slate-50/80 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      توقيت الحصة الأصلية (اختياري)
                    </label>
                    <select
                      value={compOriginalPeriod}
                      onChange={(e) => setCompOriginalPeriod(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-xs bg-slate-50/80 border border-slate-200 rounded-xl tabular-nums"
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
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ملاحظة (اختياري)
                </label>
                <input
                  type="text"
                  value={compNotes}
                  onChange={(e) => setCompNotes(e.target.value)}
                  placeholder="تفاصيل إضافية..."
                  className="w-full min-h-[44px] px-3 py-2 text-xs bg-slate-50/80 border border-slate-200 rounded-xl"
                />
              </div>

              <button
                type="submit"
                disabled={savingComp}
                className="w-full min-h-[48px] px-5 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer disabled:opacity-60 active:scale-[0.99]"
              >
                {savingComp ? 'جاري التسجيل...' : 'تأكيد تسجيل تعويض الحصة'}
              </button>
            </form>

            {/* My Registered Compensations */}
            {mySubstitutions.length > 0 && (
              <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
                <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200 text-xs font-bold text-slate-900">
                  حصص التعويض المسجلة لك
                </div>
                <div className="divide-y divide-slate-100">
                  {mySubstitutions.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-4 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="font-bold text-slate-900">
                          {sub.className} ·{' '}
                          <span className="font-normal text-slate-600">
                            {sub.room || '—'}
                          </span>
                        </div>
                        <div className="text-slate-500 tabular-nums">
                          {formatArabicDate(sub.date)} ·{' '}
                          <span dir="ltr">{sub.period}</span> ·{' '}
                          {sub.reasonType === 'absent_teacher'
                            ? `غياب: ${sub.absentTeacherName}`
                            : 'حصة فراغ'}
                        </div>
                      </div>
                      {confirmCancelSubId === sub.id ? (
                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCancelCompensation(sub.id)}
                            className="min-h-[36px] px-2.5 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                          >
                            تأكيد
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelSubId(null)}
                            className="min-h-[36px] px-2 text-[11px] text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelSubId(sub.id)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-xl cursor-pointer"
                          title="إلغاء التعويض"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Fixed Bottom Thumb Navigation Bar (Mobile) */}
      <nav
        aria-label="تنقل تطبيق الأستاذ"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 h-16 grid grid-cols-3 items-center"
      >
        <button
          type="button"
          onClick={() => setTab('now')}
          className={`h-full flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
            tab === 'now' ? 'text-teal-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <Clock className="w-5 h-5" />
          <span className="text-[11px]">الحصة الحالية</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('schedule')}
          className={`h-full flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
            tab === 'schedule'
              ? 'text-teal-700 font-semibold'
              : 'text-slate-500'
          }`}
        >
          <Calendar className="w-5 h-5" />
          <span className="text-[11px]">التوقيت الأسبوعي</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('compensate')}
          className={`h-full flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
            tab === 'compensate'
              ? 'text-teal-700 font-semibold'
              : 'text-slate-500'
          }`}
        >
          <ArrowLeftRight className="w-5 h-5" />
          <span className="text-[11px]">تعويض حصة</span>
        </button>
      </nav>
    </div>
  );
}
