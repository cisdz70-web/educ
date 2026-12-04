import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CalendarCheck,
  Clock,
  FileCheck2,
  Minus,
  Phone,
  Plus,
  ShieldAlert,
  Smartphone,
  UserCheck,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import type { AnalyticsSummary, AttendanceStatus } from '../types.ts';
import {
  apiRequest,
  formatArabicDate,
  formatShortDay,
  STATUS_LABELS,
} from '../lib/api.ts';

type PendingJustificationRow = AnalyticsSummary['pendingJustifications'][number];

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
  updatingThreshold: boolean;
  onSeedSample: () => void;
  onUpdateThreshold: (nextThreshold: number) => void;
  onNavigateClasses: () => void;
  onOpenLogsForSession: (classId: number, date: string) => void;
  onOpenStudentLogs: (search: string) => void;
  onDataUpdated: () => Promise<void>;
}

export function DashboardView({
  analytics,
  loading,
  error,
  seeding,
  updatingThreshold,
  onSeedSample,
  onUpdateThreshold,
  onNavigateClasses,
  onOpenLogsForSession,
  onOpenStudentLogs,
  onDataUpdated,
}: DashboardViewProps) {
  const [hoveredDayIndex, setHoveredDayIndex] = useState<number | null>(null);
  const [alertFilter, setAlertFilter] = useState<'exceeded' | 'all'>('exceeded');
  const [justifyingItem, setJustifyingItem] =
    useState<PendingJustificationRow | null>(null);
  const [justifyStatus, setJustifyStatus] =
    useState<AttendanceStatus>('excused');
  const [justifyText, setJustifyText] = useState('');
  const [savingJustification, setSavingJustification] = useState(false);
  const [justifyError, setJustifyError] = useState<string | null>(null);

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

  if (loading && !analytics) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-white border border-slate-200 rounded-xl p-5 h-28 animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl h-80 animate-pulse" />
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl h-80 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 text-rose-800 text-sm">
        {error}
      </div>
    );
  }

  if (!analytics || analytics.totalClasses === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center max-w-2xl mx-auto my-8 space-y-5">
        <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
          <CalendarCheck className="w-6 h-6" />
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
            className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer disabled:opacity-60 min-h-[44px]"
          >
            {seeding ? 'جاري إنشاء البيانات...' : 'تعبئة بيانات متوسطة نموذجية للبدء'}
          </button>
          <button
            type="button"
            onClick={onNavigateClasses}
            className="px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors flex items-center gap-2 cursor-pointer min-h-[44px]"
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
    chronicAbsentees,
    recentSessions,
    classBreakdown,
    pendingJustifications = [],
    alertThreshold,
    exceededAlertsCount,
    approachingAlertsCount,
  } = analytics;

  const displayedAlerts =
    alertFilter === 'exceeded'
      ? chronicAbsentees.filter(
          (st) => st.alertLevel === 'exceeded' || st.alertLevel === 'critical'
        )
      : chronicAbsentees;

  const scrollToAlerts = () => {
    const el = document.getElementById('threshold-alerts-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Threshold Alert Banner when students exceed unexplained absence limit */}
      {exceededAlertsCount > 0 && (
        <div
          role="status"
          className="bg-rose-50 border border-rose-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3 min-w-0">
            <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0" />
            <div className="text-sm text-rose-950">
              <span className="font-semibold">
                تنبيه انضباط: {exceededAlertsCount}{' '}
                {exceededAlertsCount === 1 ? 'تلميذ تجاوز' : 'تلاميذ تجاوزوا'}{' '}
                الحد المسموح للغيابات غير المبررة
              </span>
              <span className="text-rose-800 mr-2 tabular-nums">
                (أكثر من {alertThreshold}{' '}
                {alertThreshold === 1 ? 'غياب' : 'غيابات'})
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={scrollToAlerts}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            عرض قائمة التنبيهات
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>نسبة الحضور اليوم</span>
            <UserCheck className="w-4 h-4 text-teal-700" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {today.attendanceRate}%
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {today.present} من أصل {today.totalMarked || analytics.totalStudents}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>الغيابات غير المبررة اليوم</span>
            <UserX className="w-4 h-4 text-rose-700" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-rose-700 tabular-nums">
              {today.absent}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              تلاميذ غائبون
            </span>
          </div>
        </div>

        <div
          className={`bg-white border rounded-xl p-5 flex flex-col justify-between ${
            exceededAlertsCount > 0 ? 'border-rose-300' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>تجاوزوا حد الغياب غير المبرر</span>
            <ShieldAlert
              className={`w-4 h-4 ${
                exceededAlertsCount > 0 ? 'text-rose-700' : 'text-slate-400'
              }`}
            />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span
              className={`text-3xl font-bold tabular-nums ${
                exceededAlertsCount > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {exceededAlertsCount}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              الحد: &gt; {alertThreshold} · على الحد: {approachingAlertsCount}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>حصص التطبيق والمداومة اليوم</span>
            <Smartphone className="w-4 h-4 text-teal-700" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {today.sessionsSubmittedToday}
            </span>
            <span className="text-xs text-slate-500 whitespace-nowrap">
              حصة مسجلة اليوم
            </span>
          </div>
        </div>
      </div>

      {/* Main Grid: 7-Day Attendance Trend + Teacher App Live Sync Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* 7-Day Attendance Chart */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                منحنى الحضور خلال أيام الدراسة (الأحد – الخميس)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                النسبة المئوية للحضور اليومي المسجلة (باستثناء عطلة الجمعة
                والسبت)
              </p>
            </div>
            <div className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {analytics.totalClasses} أقسام · {analytics.totalStudents} تلميذاً
            </div>
          </div>

          <div className="py-6 flex-1 flex flex-col justify-end">
            <div className="grid grid-cols-5 gap-3 sm:gap-5 items-end h-52 pt-6">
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
                      <div className="absolute -top-9 z-10 bg-slate-900 text-white text-[11px] px-2.5 py-1 rounded-md whitespace-nowrap tabular-nums">
                        {day.rate !== null
                          ? `${day.rate}% · ${day.absent} غياب`
                          : 'لا توجد حصص'}
                      </div>
                    )}
                    <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                      {day.rate !== null ? `${day.rate}%` : '—'}
                    </span>
                    <div className="w-full max-w-[38px] bg-slate-100 rounded-t-lg h-36 flex items-end overflow-hidden">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-full rounded-t-lg transition-all duration-200 ${
                          day.rate === null
                            ? 'bg-slate-200'
                            : day.rate >= 90
                            ? 'bg-teal-700'
                            : day.rate >= 75
                            ? 'bg-amber-600'
                            : 'bg-rose-700'
                        }`}
                      />
                    </div>
                    <div className="text-center">
                      <div className="text-xs font-medium text-slate-700">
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

          {/* Class Breakdown Summary Strip */}
          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-xs font-semibold text-slate-700 mb-3">
              نسبة الانضباط حسب الأقسام
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {classBreakdown.slice(0, 4).map((cls) => (
                <div
                  key={cls.id}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-100"
                >
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {cls.name}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                    <span>الحضور: {cls.attendanceRate}%</span>
                    <span className="text-rose-700">{cls.absent} غياب</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Live Teacher App Submissions */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                الوارد من التطبيق والمداومة
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                آخر أوراق المناداة المرسلة من تطبيق الأساتذة ومشرفي التربية
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto mt-2">
            {recentSessions.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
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
                      <span>{sess.period}</span>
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
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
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

      {/* Threshold-Based Unexplained Absence Alerts Section */}
      <section
        id="threshold-alerts-section"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                نظام التنبيه عند تجاوز حد الغيابات غير المبررة
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                إبراز التلاميذ الذين تجاوزوا الحد المسموح به (أكثر من{' '}
                <span className="font-semibold text-slate-700 tabular-nums">
                  {alertThreshold}
                </span>{' '}
                {alertThreshold === 1 ? 'غياب غير مبرر' : 'غيابات غير مبررة'})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Segmented Filter */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setAlertFilter('exceeded')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  alertFilter === 'exceeded'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                المتجاوزون للحد ({exceededAlertsCount})
              </button>
              <button
                type="button"
                onClick={() => setAlertFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  alertFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                شامل المقتربين ({chronicAbsentees.length})
              </button>
            </div>

            {/* Threshold Stepper Control */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
              <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                عتبة التنبيه:
              </span>
              <button
                type="button"
                disabled={updatingThreshold || alertThreshold <= 1}
                onClick={() => onUpdateThreshold(alertThreshold - 1)}
                aria-label="إنقاص عتبة التنبيه"
                className="w-7 h-7 flex items-center justify-center rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="text-sm font-bold text-slate-900 w-6 text-center tabular-nums">
                {alertThreshold}
              </span>
              <button
                type="button"
                disabled={updatingThreshold || alertThreshold >= 30}
                onClick={() => onUpdateThreshold(alertThreshold + 1)}
                aria-label="زيادة عتبة التنبيه"
                className="w-7 h-7 flex items-center justify-center rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {displayedAlerts.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            {alertFilter === 'exceeded'
              ? `لا يوجد أي تلميذ تجاوز عتبة ${alertThreshold} ${
                  alertThreshold === 1 ? 'غياب' : 'غيابات'
                } غير مبررة حالياً.`
              : 'لا توجد حالات غياب غير مبرر تستدعي التنبيه حالياً.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-3">التلميذ</th>
                  <th className="py-2.5 px-3">القسم</th>
                  <th className="py-2.5 px-3">مستوى التنبيه</th>
                  <th className="py-2.5 px-3">غير مبرر</th>
                  <th className="py-2.5 px-3">آخر غياب غير مبرر</th>
                  <th className="py-2.5 px-3">مبرر / تأخر</th>
                  <th className="py-2.5 px-3">ولي الأمر</th>
                  <th className="py-2.5 px-3 text-left">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {displayedAlerts.map((st) => {
                  const isCritical = st.alertLevel === 'critical';
                  const isExceeded = st.alertLevel === 'exceeded';
                  const rowBg = isCritical
                    ? 'bg-rose-50/80 hover:bg-rose-50'
                    : isExceeded
                    ? 'bg-rose-50/40 hover:bg-rose-50/70'
                    : 'bg-amber-50/30 hover:bg-amber-50/60';

                  return (
                    <tr key={st.studentId} className={rowBg}>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">
                          {st.studentName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono-num">
                          {st.studentCode}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 text-xs sm:text-sm">
                        {st.className}
                      </td>
                      <td className="py-3 px-3">
                        {isCritical ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800 whitespace-nowrap">
                            <AlertOctagon className="w-4 h-4 shrink-0" />
                            <span>
                              تجاوز حرج (+{st.excessCount} فوق الحد)
                            </span>
                          </span>
                        ) : isExceeded ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>
                              تجاوز الحد (+{st.excessCount} فوق الحد)
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>بلغ الحد الأقصى</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-bold text-rose-700 tabular-nums">
                        {st.unexcusedCount}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 tabular-nums">
                        {st.lastUnexplainedDate
                          ? formatArabicDate(st.lastUnexplainedDate)
                          : '—'}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 tabular-nums">
                        {st.excusedCount} مبرر · {st.lateCount} تأخر
                      </td>
                      <td className="py-3 px-3 text-slate-700 text-xs">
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
                      <td className="py-3 px-3 text-left">
                        <button
                          type="button"
                          onClick={() => onOpenStudentLogs(st.studentName)}
                          className="px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          مراجعة وتبرير
                        </button>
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
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <FileCheck2 className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                تبرير الغيابات والتأخرات من لوحة التحكم
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                برّر غياب أو تأخر التلاميذ من هنا، وستظهر نتيجة التبرير مباشرةً
                في تطبيق الأستاذ وسجلات المنصة.
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-slate-600 tabular-nums">
            {pendingJustifications.length} حالة بانتظار التبرير
          </span>
        </div>

        {pendingJustifications.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            لا توجد حالات غياب أو تأخر غير مبررة بانتظار المعالجة حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-3">التلميذ</th>
                  <th className="py-2.5 px-3">القسم</th>
                  <th className="py-2.5 px-3">التاريخ والحصة</th>
                  <th className="py-2.5 px-3">الحالة المرصودة</th>
                  <th className="py-2.5 px-3">مسجل من طرف</th>
                  <th className="py-2.5 px-3">هاتف الولي</th>
                  <th className="py-2.5 px-3 text-left">التبرير</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {pendingJustifications.map((item) => (
                  <tr key={item.recordId} className="hover:bg-slate-50/80">
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">
                        {item.studentName}
                      </div>
                      <div className="text-xs text-slate-400 font-mono-num">
                        {item.studentCode}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 text-xs sm:text-sm">
                      {item.className}
                    </td>
                    <td className="py-3 px-3 tabular-nums">
                      <div className="text-xs font-medium text-slate-800">
                        {formatArabicDate(item.date)}
                      </div>
                      <div className="text-xs text-slate-400">{item.period}</div>
                    </td>
                    <td className="py-3 px-3">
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
                    <td className="py-3 px-3 text-xs text-slate-600">
                      {item.recordedByName}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 font-mono-num">
                      <span dir="ltr">{item.guardianPhone || '—'}</span>
                    </td>
                    <td className="py-3 px-3 text-left">
                      <button
                        type="button"
                        onClick={() => openJustificationModal(item)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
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

      {justifyingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5">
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
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {justifyError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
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
                      className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        justifyStatus === st
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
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
                      className="px-2.5 py-1 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors cursor-pointer"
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
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setJustifyingItem(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingJustification}
                  className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingJustification ? 'جاري الحفظ...' : 'اعتماد التبرير'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
