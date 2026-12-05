import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileCheck2,
  Phone,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Smartphone,
  Trash2,
  UserCheck,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AbsenceEscalationStage,
  AnalyticsSummary,
  AttendanceStatus,
  IssuedAbsenceNoticeStage,
  StudentAbsenceAlertItem,
} from '../types.ts';
import {
  ABSENCE_ESCALATION_META,
  apiRequest,
  formatArabicDate,
  formatShortDay,
  ISSUED_NOTICE_STAGES,
  STATUS_LABELS,
} from '../lib/api.ts';

type PendingJustificationRow = AnalyticsSummary['pendingJustifications'][number];
type AlertStageFilter =
  | 'active'
  | 'notice_1'
  | 'notice_2'
  | 'formal_warning'
  | 'strike_off'
  | 'monitoring';

const DASHBOARD_JUSTIFICATION_PRESETS = [
  'شهادة طبية',
  'عذر عائلي مقبول',
  'مراجعة إدارية',
  'ظرف طارئ',
];

interface DashboardViewProps {
  analytics: AnalyticsSummary | null;
  loading: boolean;
  error: string | null;
  seeding: boolean;
  updatingThreshold?: boolean;
  onSeedSample: () => void;
  onUpdateThreshold?: (nextThreshold: number) => void;
  onNavigateClasses: () => void;
  onOpenLogsForSession: (classId: number, date: string) => void;
  onOpenStudentLogs: (search: string) => void;
  onOpenPrintReports?: () => void;
  onDataUpdated: () => Promise<void>;
}

function renderEscalationIndicator(stage: AbsenceEscalationStage) {
  switch (stage) {
    case 'strike_off':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800 whitespace-nowrap">
          <AlertOctagon className="w-4 h-4 shrink-0" />
          <span>الشطب (32+ يوماً)</span>
        </span>
      );
    case 'formal_warning':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 whitespace-nowrap">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>إعذار (25+ يوماً)</span>
        </span>
      );
    case 'notice_2':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 whitespace-nowrap">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>إشعار 2 (10+ أيام)</span>
        </span>
      );
    case 'notice_1':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
          <Bell className="w-3.5 h-3.5 shrink-0" />
          <span>إشعار 1 (3+ أيام)</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>قيد المراقبة (1–2 يوم)</span>
        </span>
      );
  }
}

export function DashboardView({
  analytics,
  loading,
  error,
  seeding,
  onSeedSample,
  onNavigateClasses,
  onOpenLogsForSession,
  onOpenStudentLogs,
  onOpenPrintReports,
  onDataUpdated,
}: DashboardViewProps) {
  const [hoveredDayIndex, setHoveredDayIndex] = useState<number | null>(null);
  const [stageFilter, setStageFilter] = useState<AlertStageFilter>('active');
  const [alertSearch, setAlertSearch] = useState('');

  // Justification Modal State
  const [justifyingItem, setJustifyingItem] =
    useState<PendingJustificationRow | null>(null);
  const [justifyStatus, setJustifyStatus] =
    useState<AttendanceStatus>('excused');
  const [justifyText, setJustifyText] = useState('');
  const [savingJustification, setSavingJustification] = useState(false);
  const [justifyError, setJustifyError] = useState<string | null>(null);

  // Notice Documentation & Print Modal State
  const [noticeModalStudentId, setNoticeModalStudentId] = useState<
    number | null
  >(null);
  const [noticeStage, setNoticeStage] =
    useState<IssuedAbsenceNoticeStage>('notice_1');
  const [noticeNotes, setNoticeNotes] = useState('');
  const [savingNotice, setSavingNotice] = useState(false);
  const [confirmDeleteNoticeId, setConfirmDeleteNoticeId] = useState<
    number | null
  >(null);
  const [noticeError, setNoticeError] = useState<string | null>(null);
  const [noticeFeedback, setNoticeFeedback] = useState<string | null>(null);

  // Official Notice Letterhead Fields (persisted locally for convenience)
  const [docWilaya, setDocWilaya] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('hader_doc_wilaya') ?? 'قسنطينة'
      : 'قسنطينة'
  );
  const [docSchoolName, setDocSchoolName] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('hader_doc_school') ?? 'بن لحرش عمار'
      : 'بن لحرش عمار'
  );
  const [docCity, setDocCity] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('hader_doc_city') ?? 'ابن باديس'
      : 'ابن باديس'
  );
  const [docRefNumber, setDocRefNumber] = useState('');
  const [docBirthDate, setDocBirthDate] = useState('');
  const [docGuardianAddress, setDocGuardianAddress] = useState('');

  const absenceAlerts = analytics?.absenceAlerts ?? [];

  const activeNoticeStudent: StudentAbsenceAlertItem | null = useMemo(() => {
    if (!noticeModalStudentId) return null;
    return (
      absenceAlerts.find((a) => a.studentId === noticeModalStudentId) || null
    );
  }, [absenceAlerts, noticeModalStudentId]);

  const barcodeBars = useMemo(() => {
    const code = activeNoticeStudent?.studentCode || '000000';
    const bars: Array<{ x: number; w: number }> = [];
    let x = 2;
    for (let i = 0; i < 28; i++) {
      const ch = code.charCodeAt(i % code.length);
      const barWidth = ((ch + i * 7) % 3) + 1;
      const gapWidth = ((ch * 3 + i) % 2) + 1.5;
      bars.push({ x, w: barWidth });
      x += barWidth + gapWidth;
    }
    return { bars, width: Math.ceil(x + 2) };
  }, [activeNoticeStudent?.studentCode]);

  const openJustificationModal = (item: PendingJustificationRow) => {
    setJustifyingItem(item);
    setJustifyStatus('excused');
    setJustifyText(item.justification || '');
    setJustifyError(null);
  };

  const handleSaveJustification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!justifyingItem) return;
    setSavingJustification(true);
    setJustifyError(null);
    try {
      await apiRequest(`/api/attendance/records/${justifyingItem.recordId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: justifyStatus,
          justification: justifyText,
        }),
      });
      setJustifyingItem(null);
      await onDataUpdated();
    } catch (err: any) {
      setJustifyError(err.message || 'تعذر حفظ التبرير.');
    } finally {
      setSavingJustification(false);
    }
  };

  const openNoticeModal = (studentAlert: StudentAbsenceAlertItem) => {
    const defaultStage: IssuedAbsenceNoticeStage =
      studentAlert.escalationStage !== 'normal' &&
      studentAlert.escalationStage !== 'monitoring'
        ? studentAlert.escalationStage
        : 'notice_1';
    setNoticeModalStudentId(studentAlert.studentId);
    setNoticeStage(defaultStage);
    const existing = studentAlert.issuedNotices.find(
      (n) => n.stage === defaultStage
    );
    setNoticeNotes(existing?.notes || '');
    setDocRefNumber('');
    setDocBirthDate('');
    setDocGuardianAddress(studentAlert.guardianPhone || '');
    setConfirmDeleteNoticeId(null);
    setNoticeError(null);
    setNoticeFeedback(null);
  };

  const handleSelectNoticeStage = (stage: IssuedAbsenceNoticeStage) => {
    setNoticeStage(stage);
    setConfirmDeleteNoticeId(null);
    setNoticeError(null);
    setNoticeFeedback(null);
    if (activeNoticeStudent) {
      const existing = activeNoticeStudent.issuedNotices.find(
        (n) => n.stage === stage
      );
      setNoticeNotes(existing?.notes || '');
    }
  };

  const handleIssueNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNoticeStudent) return;
    setSavingNotice(true);
    setNoticeError(null);
    setNoticeFeedback(null);
    try {
      await apiRequest('/api/absence-notices', {
        method: 'POST',
        body: JSON.stringify({
          studentId: activeNoticeStudent.studentId,
          stage: noticeStage,
          absentDaysAtIssue: activeNoticeStudent.absentDaysCount,
          notes: noticeNotes,
        }),
      });
      setNoticeFeedback(
        `تم توثيق «${ABSENCE_ESCALATION_META[noticeStage].shortLabel}» للتلميذ ${activeNoticeStudent.studentName} بنجاح.`
      );
      await onDataUpdated();
    } catch (err: any) {
      setNoticeError(err.message || 'تعذر توثيق الإشعار.');
    } finally {
      setSavingNotice(false);
    }
  };

  const handleDeleteNotice = async (noticeId: number) => {
    setSavingNotice(true);
    setNoticeError(null);
    setNoticeFeedback(null);
    try {
      await apiRequest(`/api/absence-notices/${noticeId}`, {
        method: 'DELETE',
      });
      setConfirmDeleteNoticeId(null);
      setNoticeFeedback('تم إلغاء توثيق المرحلة المحددة.');
      await onDataUpdated();
    } catch (err: any) {
      setNoticeError(err.message || 'تعذر إلغاء توثيق المرحلة.');
    } finally {
      setSavingNotice(false);
    }
  };

  if (loading && !analytics) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-white border border-slate-200/80 rounded-2xl p-5 h-32 animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl h-96 animate-pulse" />
          <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl h-96 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-6 text-rose-800 text-sm">
        {error}
      </div>
    );
  }

  if (!analytics || analytics.totalClasses === 0) {
    return (
      <div className="bg-white border border-slate-200/80 rounded-2xl p-8 sm:p-12 text-center max-w-2xl mx-auto my-8 space-y-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center mx-auto">
          <CalendarCheck className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h2 className="font-display text-xl font-bold text-slate-900">
            ابدأ بإعداد أقسام المتوسطة وتلاميذها
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
            لا توجد أقسام دراسية مسجلة بعد. يمكنك إضافة أقسام المتوسطة وتلاميذها
            يدوياً، أو تعبئة 4 أقسام نموذجية (من الأولى إلى الرابعة متوسط) مع
            سجلات غياب جاهزة لتجربة الربط بين لوحة الإدارة وتطبيق الأساتذة مباشرة.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onSeedSample}
            disabled={seeding}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-all cursor-pointer disabled:opacity-60 min-h-[44px] shadow-[0_2px_6px_rgba(15,118,110,0.22)] active:scale-[0.985]"
          >
            {seeding ? 'جاري إنشاء البيانات...' : 'تعبئة بيانات متوسطة نموذجية للبدء'}
          </button>
          <button
            type="button"
            onClick={onNavigateClasses}
            className="px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors flex items-center gap-2 cursor-pointer min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة قسم يدوياً</span>
          </button>
        </div>
      </div>
    );
  }

  const {
    today,
    trend7Days,
    recentSessions,
    classBreakdown,
    pendingJustifications = [],
    escalationSummary = {
      notice1Count: 0,
      notice2Count: 0,
      formalWarningCount: 0,
      strikeOffCount: 0,
      monitoringCount: 0,
      activeAlertsCount: 0,
      pendingActionCount: 0,
    },
  } = analytics;

  const displayedAlerts = absenceAlerts.filter((st) => {
    if (stageFilter === 'active') {
      if (st.escalationStage === 'monitoring' || st.escalationStage === 'normal') {
        return false;
      }
    } else if (st.escalationStage !== stageFilter) {
      return false;
    }

    const q = alertSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      st.studentName.toLowerCase().includes(q) ||
      st.studentCode.toLowerCase().includes(q) ||
      st.className.toLowerCase().includes(q)
    );
  });

  const scrollToAlerts = () => {
    const el = document.getElementById('absence-escalation-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const noticeModalMeta = ABSENCE_ESCALATION_META[noticeStage];
  const existingNoticeForSelectedStage = activeNoticeStudent?.issuedNotices.find(
    (n) => n.stage === noticeStage
  );

  // Proportional SVG progress ring math for Today Attendance Rate
  const ringRadius = 18;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedRate = Math.max(0, Math.min(100, today.attendanceRate));
  const ringDashOffset =
    ringCircumference - (clampedRate / 100) * ringCircumference;

  const isSevereEscalation =
    escalationSummary.strikeOffCount > 0 ||
    escalationSummary.formalWarningCount > 0;

  return (
    <div className="space-y-6">
      {/* Priority Escalation Alert Bar */}
      {escalationSummary.activeAlertsCount > 0 && (
        <div
          role="status"
          className={`border rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
            isSevereEscalation
              ? 'bg-rose-50/90 border-rose-200'
              : 'bg-amber-50/90 border-amber-200'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isSevereEscalation
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-amber-100 text-amber-700'
              }`}
            >
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="text-sm text-slate-900">
              <span className="font-bold">
                تنبيهات الغياب القانونية: {escalationSummary.activeAlertsCount}{' '}
                {escalationSummary.activeAlertsCount === 1 ? 'تلميذ' : 'تلاميذ'}
              </span>
              <span className="text-slate-700 mr-2 text-xs sm:text-sm tabular-nums">
                إشعار 1: {escalationSummary.notice1Count} · إشعار 2:{' '}
                {escalationSummary.notice2Count} · إعذار:{' '}
                {escalationSummary.formalWarningCount} · الشطب:{' '}
                {escalationSummary.strikeOffCount}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={scrollToAlerts}
            className={`h-9 px-4 text-xs font-semibold text-white rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.985] ${
              isSevereEscalation
                ? 'bg-rose-700 hover:bg-rose-800'
                : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            مراجعة التنبيهات والإشعارات
          </button>
        </div>
      )}

      {/* 4-Column Architectural KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Attendance Rate with Ring */}
        <div className="surface-card p-5 flex items-center justify-between gap-4 transition-all duration-150 hover:border-slate-300/90">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-1.5 text-slate-500 text-xs font-medium">
              <UserCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              <span>نسبة الحضور اليوم</span>
            </div>
            <div className="text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
              {today.attendanceRate}%
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              {today.present} حاضر من {today.totalMarked || analytics.totalStudents}
            </div>
          </div>
          <svg
            width="48"
            height="48"
            viewBox="0 0 48 48"
            className="shrink-0 -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="24"
              cy="24"
              r={ringRadius}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="4.5"
            />
            <circle
              cx="24"
              cy="24"
              r={ringRadius}
              fill="none"
              stroke="#0f766e"
              strokeWidth="4.5"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringDashOffset}
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* KPI 2: Today Unexcused Absences */}
        <div className="surface-card p-5 flex flex-col justify-between transition-all duration-150 hover:border-slate-300/90">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>الغيابات غير المبررة اليوم</span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <UserX className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-bold text-rose-700 tabular-nums tracking-tight">
              {today.absent}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              متأخر: {today.late} · مبرر: {today.excused}
            </span>
          </div>
        </div>

        {/* KPI 3: Legal Escalation Alerts */}
        <div
          className={`bg-white border rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_6px_20px_-6px_rgba(15,23,42,0.035)] flex flex-col justify-between transition-all duration-150 ${
            escalationSummary.activeAlertsCount > 0
              ? 'border-rose-300/90 hover:border-rose-400'
              : 'border-slate-200/80 hover:border-slate-300/90'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>تنبيهات الغياب (3+ أيام)</span>
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                escalationSummary.activeAlertsCount > 0
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span
              className={`text-3xl font-bold tabular-nums tracking-tight ${
                escalationSummary.activeAlertsCount > 0
                  ? 'text-rose-700'
                  : 'text-slate-900'
              }`}
            >
              {escalationSummary.activeAlertsCount}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              إشعارات:{' '}
              {escalationSummary.notice1Count + escalationSummary.notice2Count}{' '}
              · إعذار/شطب:{' '}
              {escalationSummary.formalWarningCount +
                escalationSummary.strikeOffCount}
            </span>
          </div>
        </div>

        {/* KPI 4: Sessions Submitted Today */}
        <div className="surface-card p-5 flex flex-col justify-between transition-all duration-150 hover:border-slate-300/90">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>حصص التطبيق والمداومة اليوم</span>
            <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
              <Smartphone className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
              {today.sessionsSubmittedToday}
            </span>
            <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {analytics.totalClasses} أقسام · {analytics.totalStudents} تلميذاً
            </span>
          </div>
        </div>
      </div>

      {/* Main Grid: 7-Day Attendance Chart + Live Sync Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* School-Week Attendance Trend */}
        <section className="lg:col-span-7 surface-card p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                منحنى الحضور خلال أيام الدراسة (الأحد – الخميس)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                النسبة المئوية للحضور اليومي المسجلة (باستثناء عطلة الجمعة
                والسبت)
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 tabular-nums">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-teal-700" />
                90%+
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-amber-600" />
                75–89%
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-rose-700" />
                &lt;75%
              </span>
            </div>
          </div>

          <div className="py-6 flex-1 flex flex-col justify-end relative">
            {/* Subtle horizontal reference gridlines */}
            <div className="relative h-48 pt-6">
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-6 bottom-10 flex flex-col justify-between pointer-events-none"
              >
                <div className="border-b border-dashed border-slate-200/80 w-full" />
                <div className="border-b border-dashed border-slate-200/80 w-full" />
                <div className="border-b border-slate-200 w-full" />
              </div>

              <div className="relative z-10 grid grid-cols-5 gap-3 sm:gap-5 items-end h-full">
                {trend7Days.map((day, idx) => {
                  const heightPct = day.rate !== null ? Math.max(day.rate, 8) : 6;
                  const isHovered = hoveredDayIndex === idx;
                  return (
                    <div
                      key={day.date}
                      onMouseEnter={() => setHoveredDayIndex(idx)}
                      onMouseLeave={() => setHoveredDayIndex(null)}
                      className="flex flex-col items-center h-full justify-end gap-2 relative group"
                    >
                      {isHovered && (
                        <div className="absolute -top-3 z-20 bg-slate-900 text-white text-[11px] px-2.5 py-1.5 rounded-lg whitespace-nowrap tabular-nums shadow-md">
                          {day.rate !== null
                            ? `${day.rate}% حضور · ${day.absent} غياب`
                            : 'لا توجد حصص مسجلة'}
                        </div>
                      )}
                      <span className="text-[11px] font-semibold text-slate-700 tabular-nums">
                        {day.rate !== null ? `${day.rate}%` : '—'}
                      </span>
                      <div className="w-full max-w-[42px] bg-slate-100/90 rounded-t-xl h-32 flex items-end overflow-hidden">
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full rounded-t-xl transition-all duration-200 ${
                            day.rate === null
                              ? 'bg-slate-200'
                              : day.rate >= 90
                              ? 'bg-teal-700 group-hover:bg-teal-800'
                              : day.rate >= 75
                              ? 'bg-amber-600 group-hover:bg-amber-700'
                              : 'bg-rose-700 group-hover:bg-rose-800'
                          }`}
                        />
                      </div>
                      <div className="text-center">
                        <div className="text-xs font-semibold text-slate-800">
                          {formatShortDay(day.date)}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {day.date.slice(5)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Class Breakdown Summary Strip */}
          <div className="border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-slate-700">
                نسبة الانضباط حسب الأقسام
              </h3>
              <button
                type="button"
                onClick={onNavigateClasses}
                className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
              >
                عرض كل الأقسام ({analytics.totalClasses})
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {classBreakdown.slice(0, 4).map((cls) => (
                <div
                  key={cls.id}
                  className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-2"
                >
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {cls.name}
                  </div>
                  <div className="h-1.5 w-full bg-slate-200/80 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, cls.attendanceRate)}%` }}
                      className={`h-full rounded-full ${
                        cls.attendanceRate >= 90
                          ? 'bg-teal-700'
                          : cls.attendanceRate >= 75
                          ? 'bg-amber-600'
                          : 'bg-rose-700'
                      }`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                    <span>{cls.attendanceRate}% حضور</span>
                    <span className="text-rose-700 font-medium">
                      {cls.absent} غياب
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Live Teacher App & Duty Submissions */}
        <section className="lg:col-span-5 surface-card p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                الوارد من التطبيق والمداومة
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                آخر أوراق المناداة المرسلة من تطبيق الأساتذة ومشرفي التربية
              </p>
            </div>
            <span className="text-xs font-mono-num text-slate-400 tabular-nums">
              {recentSessions.length} حصص
            </span>
          </div>

          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto mt-1">
            {recentSessions.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-500">
                لم يتم إرسال أي حصة مناداة بعد.
              </div>
            ) : (
              recentSessions.slice(0, 6).map((sess) => (
                <div
                  key={sess.id}
                  className="py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {sess.className}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5 tabular-nums">
                      <span>
                        {sess.isDutyCover
                          ? `مداومة: ${sess.supervisorName || sess.teacherName}`
                          : sess.teacherName}
                      </span>
                      {sess.isDutyCover && sess.absentTeacherName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-rose-700 font-medium">
                            غياب الأستاذ: {sess.absentTeacherName}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatArabicDate(sess.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr">{sess.period}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-left text-xs tabular-nums">
                      {sess.counts.absent > 0 ? (
                        <span className="font-semibold text-rose-700">
                          {sess.counts.absent} غائب
                        </span>
                      ) : (
                        <span className="font-medium text-teal-700">
                          حضور كامل
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLogsForSession(sess.classId, sess.date)
                      }
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                    >
                      عرض السجل
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* 4-Stage Legal Absence Escalation Alerts Section */}
      <section
        id="absence-escalation-section"
        className="surface-card p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
              <Bell className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                تنبيهات وإشعارات غياب التلاميذ (السلم القانوني)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                متابعة تلقائية لأيام الغياب غير المبررة وتوثيق الإشعار 1 والإشعار
                2 والإعذار ومقرر الشطب
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-slate-600 tabular-nums">
              بانتظار توثيق الإجراء:{' '}
              <strong className="text-rose-700 font-bold">
                {escalationSummary.pendingActionCount}
              </strong>
            </span>
            {onOpenPrintReports && (
              <button
                type="button"
                onClick={onOpenPrintReports}
                className="h-9 px-3.5 text-xs font-semibold text-teal-800 bg-teal-50/80 hover:bg-teal-100/80 border border-teal-200/80 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة كشوف الغيابات</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive 4-Stage Escalation Filter Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              {
                key: 'notice_1' as const,
                step: '01. إشعار 1',
                threshold: '3 أيام غياب',
                desc: 'عند غياب التلميذ 3 أيام غير مبررة',
                count: escalationSummary.notice1Count,
                activeBg: 'bg-amber-50/90 border-amber-400',
                idleBg: 'bg-amber-50/40 border-amber-200/80 hover:border-amber-300',
                titleText: 'text-amber-800',
              },
              {
                key: 'notice_2' as const,
                step: '02. إشعار 2',
                threshold: '+7 أيام (10 أيام)',
                desc: 'إذا غاب 7 أيام بعد الإشعار الأول',
                count: escalationSummary.notice2Count,
                activeBg: 'bg-orange-50/90 border-orange-400',
                idleBg: 'bg-orange-50/40 border-orange-200/80 hover:border-orange-300',
                titleText: 'text-orange-800',
              },
              {
                key: 'formal_warning' as const,
                step: '03. إعذار',
                threshold: '+15 يوماً (25 يوماً)',
                desc: '15 يوماً بعد الإشعار الثاني',
                count: escalationSummary.formalWarningCount,
                activeBg: 'bg-rose-50/95 border-rose-400',
                idleBg: 'bg-rose-50/40 border-rose-200/80 hover:border-rose-300',
                titleText: 'text-rose-800',
              },
              {
                key: 'strike_off' as const,
                step: '04. الشطب',
                threshold: '32 يوم غياب',
                desc: 'عند بلوغ يوم 32 من الغياب غير المبرر',
                count: escalationSummary.strikeOffCount,
                activeBg: 'bg-rose-100/90 border-rose-500',
                idleBg: 'bg-rose-100/45 border-rose-300/80 hover:border-rose-400',
                titleText: 'text-rose-900',
              },
            ] as const
          ).map((card) => {
            const isSelected = stageFilter === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() =>
                  setStageFilter((prev) =>
                    prev === card.key ? 'active' : card.key
                  )
                }
                className={`p-3.5 rounded-xl border text-right transition-all cursor-pointer active:scale-[0.99] ${
                  isSelected ? `${card.activeBg} shadow-xs` : card.idleBg
                }`}
              >
                <div
                  className={`flex items-center justify-between text-xs font-bold ${card.titleText}`}
                >
                  <span>{card.step}</span>
                  <span className="tabular-nums">{card.threshold}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1.5">
                  {card.desc} · المسجلون:{' '}
                  <strong className="text-slate-900 tabular-nums">
                    {card.count}
                  </strong>
                </p>
              </button>
            );
          })}
        </div>

        {/* Filter Bar + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                {
                  id: 'active',
                  label: `كل التنبيهات (${escalationSummary.activeAlertsCount})`,
                },
                {
                  id: 'notice_1',
                  label: `إشعار 1 (${escalationSummary.notice1Count})`,
                },
                {
                  id: 'notice_2',
                  label: `إشعار 2 (${escalationSummary.notice2Count})`,
                },
                {
                  id: 'formal_warning',
                  label: `إعذار (${escalationSummary.formalWarningCount})`,
                },
                {
                  id: 'strike_off',
                  label: `الشطب (${escalationSummary.strikeOffCount})`,
                },
                {
                  id: 'monitoring',
                  label: `مراقبة 1–2 يوم (${escalationSummary.monitoringCount})`,
                },
              ] as Array<{ id: AlertStageFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStageFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer tabular-nums ${
                  stageFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={alertSearch}
              onChange={(e) => setAlertSearch(e.target.value)}
              placeholder="بحث باسم التلميذ أو القسم..."
              className="w-full h-9 pr-9 pl-3 text-xs bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 transition-all"
            />
          </div>
        </div>

        {displayedAlerts.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            {stageFilter === 'active'
              ? 'لا يوجد أي تلميذ بلغ 3 أيام غياب غير مبررة حالياً.'
              : 'لا يوجد تلاميذ ضمن هذا التصنيف حالياً.'}
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200/70 rounded-xl">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">التلميذ</th>
                  <th className="py-3 px-4">القسم</th>
                  <th className="py-3 px-4">أيام الغياب</th>
                  <th className="py-3 px-4">المرحلة القانونية</th>
                  <th className="py-3 px-4">توثيق الإشعارات</th>
                  <th className="py-3 px-4">ولي الأمر</th>
                  <th className="py-3 px-4 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {displayedAlerts.map((st) => {
                  const rowBg =
                    st.escalationStage === 'strike_off'
                      ? 'bg-rose-50/80 hover:bg-rose-50'
                      : st.escalationStage === 'formal_warning'
                      ? 'bg-rose-50/40 hover:bg-rose-50/70'
                      : st.escalationStage === 'notice_2'
                      ? 'bg-orange-50/35 hover:bg-orange-50/65'
                      : st.escalationStage === 'notice_1'
                      ? 'bg-amber-50/30 hover:bg-amber-50/60'
                      : 'hover:bg-slate-50/80';

                  const issuedSummary =
                    st.issuedNotices.length > 0
                      ? st.issuedNotices
                          .map((n) => ABSENCE_ESCALATION_META[n.stage].shortLabel)
                          .join(' · ')
                      : '';

                  return (
                    <tr key={st.studentId} className={rowBg}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {st.studentName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono-num">
                          {st.studentCode}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 text-xs sm:text-sm">
                        {st.className}
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <div className="font-bold text-rose-700">
                          {st.absentDaysCount}{' '}
                          {st.absentDaysCount === 1
                            ? 'يوم'
                            : st.absentDaysCount <= 10
                            ? 'أيام'
                            : 'يوماً'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {st.unexcusedCount} حصة · آخر غياب:{' '}
                          {st.lastUnexplainedDate
                            ? formatArabicDate(st.lastUnexplainedDate)
                            : '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {renderEscalationIndicator(st.escalationStage)}
                        {st.nextStage &&
                          st.daysToNextStage !== null &&
                          st.daysToNextStage > 0 && (
                            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              متبقي {st.daysToNextStage}{' '}
                              {st.daysToNextStage === 1
                                ? 'يوم'
                                : st.daysToNextStage <= 10
                                ? 'أيام'
                                : 'يوماً'}{' '}
                              على {ABSENCE_ESCALATION_META[st.nextStage].shortLabel}
                            </div>
                          )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {issuedSummary ? (
                          <div className="text-teal-800 font-medium">
                            موثق: {issuedSummary}
                          </div>
                        ) : null}
                        {st.pendingAction ? (
                          <div className="text-rose-700 font-semibold mt-0.5">
                            بانتظار إصدار{' '}
                            {ABSENCE_ESCALATION_META[st.escalationStage].shortLabel}
                          </div>
                        ) : st.escalationStage !== 'monitoring' ? (
                          <div className="text-slate-500 mt-0.5">
                            تم توثيق المرحلة الحالية
                          </div>
                        ) : (
                          <span className="text-slate-400">لم يبلغ 3 أيام</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-700 text-xs">
                        {st.guardianName && (
                          <div className="text-slate-600">{st.guardianName}</div>
                        )}
                        {st.guardianPhone ? (
                          <span className="inline-flex items-center gap-1.5 font-mono-num text-slate-700">
                            <Phone className="w-3.5 h-3.5 text-slate-400" />
                            <span dir="ltr">{st.guardianPhone}</span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-4 text-left">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openNoticeModal(st)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98]"
                          >
                            إصدار / طباعة
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenStudentLogs(st.studentName)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                          >
                            التبرير
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Dashboard Justification Center */}
      <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <FileCheck2 className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                تبرير الغيابات والتأخرات من لوحة التحكم
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                برّر غياب أو تأخر التلاميذ من هنا، وستظهر نتيجة التبرير مباشرةً
                في تطبيق الأستاذ وسجلات المنصة وتُحدَّث عدادات التنبيه تلقائياً.
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-600 tabular-nums">
            {pendingJustifications.length} حالة بانتظار التبرير
          </span>
        </div>

        {pendingJustifications.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            لا توجد حالات غياب أو تأخر غير مبررة بانتظار المعالجة حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200/70 rounded-xl">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">التلميذ</th>
                  <th className="py-3 px-4">القسم</th>
                  <th className="py-3 px-4">التاريخ والحصة</th>
                  <th className="py-3 px-4">الحالة المرصودة</th>
                  <th className="py-3 px-4">مسجل من طرف</th>
                  <th className="py-3 px-4">هاتف الولي</th>
                  <th className="py-3 px-4 text-left">التبرير</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {pendingJustifications.map((item) => (
                  <tr key={item.recordId} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {item.studentName}
                      </div>
                      <div className="text-xs text-slate-400 font-mono-num">
                        {item.studentCode}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 text-xs sm:text-sm">
                      {item.className}
                    </td>
                    <td className="py-3 px-4 tabular-nums">
                      <div className="text-xs font-medium text-slate-800">
                        {formatArabicDate(item.date)}
                      </div>
                      <div className="text-xs text-slate-400" dir="ltr">
                        {item.period}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {item.status === 'late' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>متأخر</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>غائب</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {item.recordedByName}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 font-mono-num">
                      <span dir="ltr">{item.guardianPhone || '—'}</span>
                    </td>
                    <td className="py-3 px-4 text-left">
                      <button
                        type="button"
                        onClick={() => openJustificationModal(item)}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98]"
                      >
                        تبرير
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Inline Justification Modal */}
      {justifyingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5 shadow-xl animate-modal-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  تبرير الغياب أو التأخر
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {justifyingItem.studentName} · {justifyingItem.className} ·{' '}
                  {formatArabicDate(justifyingItem.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setJustifyingItem(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {justifyError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                {justifyError}
              </div>
            )}

            <form onSubmit={handleSaveJustification} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  الحالة المعتمدة (تظهر عند الأستاذ)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    ['excused', 'absent', 'late', 'present'] as AttendanceStatus[]
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setJustifyStatus(st)}
                      className={`h-10 px-3 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                        justifyStatus === st
                          ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                          : 'bg-slate-50/60 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  سبب التبرير
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {DASHBOARD_JUSTIFICATION_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setJustifyText(preset)}
                      className="px-2.5 py-1 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={justifyText}
                  onChange={(e) => setJustifyText(e.target.value)}
                  placeholder="مثال: شهادة طبية، عذر عائلي..."
                  className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setJustifyingItem(null)}
                  className="h-10 px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingJustification}
                  className="h-10 px-5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer disabled:opacity-60 active:scale-[0.985]"
                >
                  {savingJustification ? 'جاري الحفظ...' : 'اعتماد التبرير'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Legal Notice Documentation & Official Print Modal */}
      {activeNoticeStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 space-y-5 shadow-xl animate-modal-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  إصدار وتوثيق إشعار الغياب — {activeNoticeStudent.studentName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {activeNoticeStudent.className} · إجمالي الغياب غير المبرر:{' '}
                  {activeNoticeStudent.absentDaysCount} أيام
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNoticeModalStudentId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {noticeError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                {noticeError}
              </div>
            )}
            {noticeFeedback && (
              <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{noticeFeedback}</span>
              </div>
            )}

            {/* Stage Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                اختر نوع الوثيقة / المرحلة القانونية
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ISSUED_NOTICE_STAGES.map((stageKey) => {
                  const meta = ABSENCE_ESCALATION_META[stageKey];
                  const isIssued = activeNoticeStudent.issuedNotices.some(
                    (n) => n.stage === stageKey
                  );
                  const isReached =
                    activeNoticeStudent.absentDaysCount >= meta.thresholdDays;
                  const isSelected = noticeStage === stageKey;

                  return (
                    <button
                      key={stageKey}
                      type="button"
                      onClick={() => handleSelectNoticeStage(stageKey)}
                      className={`p-2.5 text-right rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                          : isReached
                          ? 'bg-white text-slate-900 border-slate-300 hover:bg-slate-50'
                          : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="text-xs font-semibold flex items-center justify-between gap-1">
                        <span>{meta.shortLabel}</span>
                        <span className="tabular-nums text-[11px] opacity-85">
                          {meta.thresholdDays}ي
                        </span>
                      </div>
                      <div className="text-[11px] mt-1 opacity-90">
                        {isIssued
                          ? 'تم التوثيق'
                          : isReached
                          ? 'مستحق الآن'
                          : 'لم يبلغ الحد'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Official Letterhead Inputs (Not printed) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  مديرية التربية لولاية
                </label>
                <input
                  type="text"
                  value={docWilaya}
                  onChange={(e) => {
                    setDocWilaya(e.target.value);
                    localStorage.setItem('hader_doc_wilaya', e.target.value);
                  }}
                  placeholder="مثال: قسنطينة"
                  className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  متوسطة
                </label>
                <input
                  type="text"
                  value={docSchoolName}
                  onChange={(e) => {
                    setDocSchoolName(e.target.value);
                    localStorage.setItem('hader_doc_school', e.target.value);
                  }}
                  placeholder="مثال: بن لحرش عمار"
                  className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  حرر في (البلدية / الولاية)
                </label>
                <input
                  type="text"
                  value={docCity}
                  onChange={(e) => {
                    setDocCity(e.target.value);
                    localStorage.setItem('hader_doc_city', e.target.value);
                  }}
                  placeholder="مثال: ابن باديس"
                  className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  الرقم التسلسلي للإشعار
                </label>
                <input
                  type="text"
                  value={docRefNumber}
                  onChange={(e) => setDocRefNumber(e.target.value)}
                  placeholder="مثال: 14"
                  className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  تاريخ ميلاد التلميذ (اختياري)
                </label>
                <input
                  type="text"
                  value={docBirthDate}
                  onChange={(e) => setDocBirthDate(e.target.value)}
                  placeholder="YYYY/MM/DD"
                  dir="ltr"
                  className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700 text-right"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  عنوان ولي الأمر
                </label>
                <input
                  type="text"
                  value={docGuardianAddress}
                  onChange={(e) => setDocGuardianAddress(e.target.value)}
                  placeholder="العنوان أو الهاتف"
                  className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            {/* Official Document Preview Matching Standard Algerian School Notice Layout (Preserved) */}
            {(() => {
              const now = new Date();
              const currentYear = now.getFullYear();
              const currentMonth = now.getMonth() + 1;
              const schoolStartYear =
                currentMonth >= 9 ? currentYear : currentYear - 1;
              const schoolYearText = `${schoolStartYear + 1}/${schoolStartYear}`;
              const todaySlash = `${currentYear}/${String(currentMonth).padStart(
                2,
                '0'
              )}/${String(now.getDate()).padStart(2, '0')}`;

              const formatSlash = (isoDate: string) =>
                isoDate ? isoDate.replace(/-/g, '/') : '';

              const firstAbsentDate = activeNoticeStudent.absentDates[0]
                ? formatSlash(activeNoticeStudent.absentDates[0])
                : '......................';

              const notice1Rec = activeNoticeStudent.issuedNotices.find(
                (n) => n.stage === 'notice_1'
              );
              const notice2Rec = activeNoticeStudent.issuedNotices.find(
                (n) => n.stage === 'notice_2'
              );
              const warningRec = activeNoticeStudent.issuedNotices.find(
                (n) => n.stage === 'formal_warning'
              );

              const subjectText =
                noticeStage === 'notice_1'
                  ? 'الإشعار الأول بالغياب'
                  : noticeStage === 'notice_2'
                  ? 'الإشعار الثاني بالغياب'
                  : noticeStage === 'formal_warning'
                  ? 'الإعذار بالغياب'
                  : 'مقرر الشطب بسبب الغياب';

              const referenceText =
                noticeStage === 'notice_1'
                  ? 'القرار الوزاري رقم 833 المؤرخ في 1991/11/13'
                  : noticeStage === 'notice_2'
                  ? `الإشعار الأول بالغياب بتاريخ : ${
                      notice1Rec
                        ? formatSlash(notice1Rec.issuedAt.slice(0, 10))
                        : '....................'
                    }`
                  : noticeStage === 'formal_warning'
                  ? `الإشعار الثاني بالغياب بتاريخ : ${
                      notice2Rec
                        ? formatSlash(notice2Rec.issuedAt.slice(0, 10))
                        : '....................'
                    }`
                  : `الإعذار بالغياب بتاريخ : ${
                      warningRec
                        ? formatSlash(warningRec.issuedAt.slice(0, 10))
                        : '....................'
                    }`;

              const legalClauseLine =
                noticeStage === 'notice_1'
                  ? 'في المؤسسات التعليمية ولاسيما المادة : 20 منه،'
                  : noticeStage === 'notice_2'
                  ? 'في المؤسسات التعليمية ولاسيما المادة : 21 منه، وبناءً على الإشعار الأول المشار إليه في المرجع أعلاه'
                  : noticeStage === 'formal_warning'
                  ? 'في المؤسسات التعليمية ولاسيما المادة : 21 منه، وبناءً على الإشعار الثاني المشار إليه في المرجع أعلاه وبعد انقضاء 15 يوماً دون تبرير'
                  : 'في المؤسسات التعليمية، وبناءً على الإعذار المشار إليه في المرجع أعلاه وبعد بلوغ 32 يوماً من الغياب دون تبرير';

              return (
                <div
                  id="printable-notice-sheet"
                  className="border border-slate-300 rounded-xl px-7 py-7 bg-white text-black space-y-5 leading-relaxed"
                >
                  {/* Top Republic Header */}
                  <div className="text-center space-y-1.5">
                    <div className="text-sm font-bold tracking-wide">
                      الجمهورية الجزائرية الديمقراطية الشعبية
                    </div>
                    <div className="text-sm font-bold">
                      وزارة التربية الوطنية
                    </div>
                  </div>

                  {/* Two-Column Official Header Row */}
                  <div className="flex items-start justify-between gap-4 pt-1 text-[13px] font-semibold">
                    {/* Right Column (School Info) */}
                    <div className="space-y-1.5 text-right">
                      <div>
                        مديرية التربية لولاية :{' '}
                        <span className="font-bold">
                          {docWilaya.trim() || '................'}
                        </span>
                      </div>
                      <div>
                        متوسطة :{' '}
                        <span className="font-bold">
                          {docSchoolName.trim() || '................'}
                        </span>
                      </div>
                      <div className="tabular-nums">
                        الرقم :{' '}
                        <span dir="ltr">
                          {currentYear} / {docRefNumber.trim() || '............'}
                        </span>
                      </div>
                    </div>

                    {/* Left Column (Barcode + School Year) */}
                    <div className="flex flex-col items-center text-center space-y-1.5 shrink-0">
                      <div className="text-[10px] font-bold">رقم التعريف</div>
                      <svg
                        width={barcodeBars.width}
                        height="30"
                        viewBox={`0 0 ${barcodeBars.width} 30`}
                        aria-label="الرمز الشريطي للتلميذ"
                        className="bg-white"
                      >
                        {barcodeBars.bars.map((bar, idx) => (
                          <rect
                            key={idx}
                            x={bar.x}
                            y={0}
                            width={bar.w}
                            height={30}
                            fill="#000000"
                          />
                        ))}
                      </svg>
                      <div className="text-[13px] font-semibold tabular-nums pt-0.5">
                        السنة الدراسية :{' '}
                        <span dir="ltr">{schoolYearText}</span>
                      </div>
                    </div>
                  </div>

                  {/* Left-Aligned Addressee Block */}
                  <div className="w-64 mr-auto text-right text-[13px] font-semibold space-y-1 pt-2">
                    <div className="text-center pl-8 font-bold">إلى</div>
                    <div>
                      السيد(ة) :{' '}
                      <span className="font-bold">
                        {activeNoticeStudent.guardianName ||
                          '........................'}
                      </span>
                    </div>
                    <div>
                      العنوان :{' '}
                      <span>
                        {docGuardianAddress.trim() || '........................'}
                      </span>
                    </div>
                  </div>

                  {/* Subject & Reference Block */}
                  <div className="pr-2 sm:pr-12 text-[13px] font-bold space-y-1 pt-2">
                    <div>الموضوع : {subjectText}</div>
                    <div>المرجع : {referenceText}</div>
                  </div>

                  {/* Official Decision Body */}
                  <div className="space-y-3 text-[13px] font-medium pt-2">
                    <p>
                      بناءً على القرار الوزاري رقم : 833 والمؤرخ في :{' '}
                      <span dir="ltr" className="tabular-nums">
                        1991/11/13
                      </span>{' '}
                      والمتعلق بمواظبة التلاميذ
                    </p>
                    <p>{legalClauseLine}</p>
                    <p className="pt-1">
                      يؤسفني أن أنهي إلى علمكم بأن ابنكم :{' '}
                      <strong className="font-bold text-black">
                        {activeNoticeStudent.studentName}
                      </strong>
                    </p>
                    <p className="tabular-nums">
                      المولود بتاريخ :{' '}
                      <span dir="ltr">
                        {docBirthDate.trim() || '....................'}
                      </span>{' '}
                      من القسم :{' '}
                      <strong className="font-bold text-black">
                        {activeNoticeStudent.className}
                      </strong>
                    </p>
                    <p className="tabular-nums">
                      قد تغيّب عن الدراسة منذ :{' '}
                      <strong dir="ltr" className="font-bold">
                        {firstAbsentDate}
                      </strong>{' '}
                      إلى غاية يومنا هذا ({activeNoticeStudent.absentDaysCount}{' '}
                      أيام غياب غير مبرر).
                    </p>
                    <p>
                      {noticeStage === 'strike_off'
                        ? 'وعليه تقرّر شطب المعني(ة) من قوائم المؤسسة ابتداءً من تاريخ تحرير هذا المقرر.'
                        : `لذا نطلب منكم الحضور إلى المؤسسة لتبرير الغياب فور استلامكم هذا ${
                            noticeStage === 'formal_warning'
                              ? 'الإعذار'
                              : 'الإشعار'
                          }.`}
                    </p>
                  </div>

                  {/* Bottom Left Signature Block */}
                  <div className="w-64 mr-auto text-center text-[13px] font-semibold space-y-1.5 pt-4 pb-6">
                    <div className="tabular-nums">
                      حرر في : {docCity.trim() || '..........'} بتاريخ :{' '}
                      <span dir="ltr">{todaySlash}</span>
                    </div>
                    <div className="font-bold">مدير(ة) المؤسسة</div>
                    <div className="text-xs font-medium pt-6">
                      الاسم واللقب مع الإمضاء والختم
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Record / Issue Form */}
            <form onSubmit={handleIssueNotice} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ملاحظات توثيق الإرسال أو رقم البريد المضمون (اختياري)
                </label>
                <input
                  type="text"
                  value={noticeNotes}
                  onChange={(e) => setNoticeNotes(e.target.value)}
                  placeholder="مثال: سُلّم الإشعار لولي الأمر يدوياً أو عبر البريد المضمون رقم..."
                  className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 transition-all"
                />
              </div>

              {existingNoticeForSelectedStage && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    موثق بتاريخ{' '}
                    <strong className="text-slate-900">
                      {formatArabicDate(
                        existingNoticeForSelectedStage.issuedAt.slice(0, 10)
                      )}
                    </strong>{' '}
                    بواسطة {existingNoticeForSelectedStage.issuedByName} (عند{' '}
                    {existingNoticeForSelectedStage.absentDaysAtIssue} أيام غياب)
                  </span>
                  {confirmDeleteNoticeId === existingNoticeForSelectedStage.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={savingNotice}
                        onClick={() =>
                          handleDeleteNotice(existingNoticeForSelectedStage.id)
                        }
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        تأكيد الإلغاء
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteNoticeId(null)}
                        className="px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        تراجع
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={savingNotice}
                      onClick={() =>
                        setConfirmDeleteNoticeId(
                          existingNoticeForSelectedStage.id
                        )
                      }
                      className="inline-flex items-center gap-1 text-rose-700 hover:underline cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>إلغاء التوثيق</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-10 px-4 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة الوثيقة</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNoticeModalStudentId(null)}
                    className="h-10 px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    إغلاق
                  </button>
                  <button
                    type="submit"
                    disabled={savingNotice}
                    className="h-10 px-5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer disabled:opacity-60 active:scale-[0.985]"
                  >
                    {savingNotice
                      ? 'جاري التوثيق...'
                      : existingNoticeForSelectedStage
                      ? `تحديث توثيق ${noticeModalMeta.shortLabel}`
                      : `توثيق إرسال ${noticeModalMeta.shortLabel}`}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
