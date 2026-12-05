import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  FileText,
  Filter,
  Layers,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import type { AttendanceLogItem, ClassItem } from '../types.ts';
import { apiRequest, formatArabicDate, STATUS_LABELS } from '../lib/api.ts';

export type ReportStatusScope =
  | 'absences_all'
  | 'absent'
  | 'late'
  | 'excused'
  | 'all';

export type ReportLayoutMode = 'detailed' | 'summary';

interface AbsenceReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  classes: ClassItem[];
  initialClassId?: string; // 'all' | String(id)
  initialDateFrom?: string;
  initialDateTo?: string;
  initialStatusScope?: ReportStatusScope;
}

interface StudentSummaryRow {
  studentId: number;
  studentName: string;
  studentCode: string;
  guardianPhone: string;
  classId: number;
  className: string;
  absentCount: number;
  excusedCount: number;
  lateCount: number;
  presentCount: number;
  lastDate: string;
}

interface GroupedClassSection {
  classId: number;
  className: string;
  gradeLevel: string;
  logs: AttendanceLogItem[];
  studentSummaries: StudentSummaryRow[];
  counts: {
    absent: number;
    excused: number;
    late: number;
    present: number;
  };
}

export function AbsenceReportModal({
  isOpen,
  onClose,
  classes,
  initialClassId = 'all',
  initialDateFrom = '',
  initialDateTo = '',
  initialStatusScope = 'absences_all',
}: AbsenceReportModalProps) {
  const [scopeMode, setScopeMode] = useState<'all' | 'single'>(
    initialClassId && initialClassId !== 'all' ? 'single' : 'all'
  );
  const [selectedClassId, setSelectedClassId] = useState<string>(
    initialClassId && initialClassId !== 'all'
      ? initialClassId
      : classes[0]
      ? String(classes[0].id)
      : ''
  );
  const [dateFrom, setDateFrom] = useState<string>(initialDateFrom);
  const [dateTo, setDateTo] = useState<string>(initialDateTo);
  const [statusScope, setStatusScope] =
    useState<ReportStatusScope>(initialStatusScope);
  const [layoutMode, setLayoutMode] = useState<ReportLayoutMode>('detailed');
  const [groupByClass, setGroupByClass] = useState<boolean>(true);
  const [pageBreakPerClass, setPageBreakPerClass] = useState<boolean>(false);

  // Official Letterhead synced with DashboardView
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

  const [rawLogs, setRawLogs] = useState<AttendanceLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialClassId && initialClassId !== 'all') {
      setScopeMode('single');
      setSelectedClassId(initialClassId);
    } else {
      setScopeMode('all');
      if (classes[0]) {
        setSelectedClassId((prev) => prev || String(classes[0].id));
      }
    }
    setDateFrom(initialDateFrom);
    setDateTo(initialDateTo);
    setStatusScope(initialStatusScope);
  }, [
    isOpen,
    initialClassId,
    initialDateFrom,
    initialDateTo,
    initialStatusScope,
    classes,
  ]);

  const fetchReportLogs = useCallback(async () => {
    if (!isOpen) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (scopeMode === 'single' && selectedClassId) {
        params.set('classId', selectedClassId);
      }
      const res = await apiRequest<{ logs: AttendanceLogItem[] }>(
        `/api/attendance/logs?${params.toString()}`
      );
      setRawLogs(res.logs);
    } catch (err: any) {
      setError(err.message || 'تعذر تحميل بيانات التقرير.');
    } finally {
      setLoading(false);
    }
  }, [isOpen, scopeMode, selectedClassId]);

  useEffect(() => {
    fetchReportLogs();
  }, [fetchReportLogs]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const applyDatePreset = (preset: 'today' | 'week' | 'month' | 'all') => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    if (preset === 'all') {
      setDateFrom('');
      setDateTo('');
      return;
    }
    if (preset === 'today') {
      setDateFrom(todayStr);
      setDateTo(todayStr);
      return;
    }
    if (preset === 'week') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      setDateFrom(d.toISOString().slice(0, 10));
      setDateTo(todayStr);
      return;
    }
    const monthStart = `${todayStr.slice(0, 8)}01`;
    setDateFrom(monthStart);
    setDateTo(todayStr);
  };

  const filteredLogs = useMemo(() => {
    return rawLogs.filter((item) => {
      if (dateFrom && item.date < dateFrom) return false;
      if (dateTo && item.date > dateTo) return false;

      if (statusScope === 'absences_all') {
        return item.status !== 'present';
      }
      if (statusScope !== 'all') {
        return item.status === statusScope;
      }
      return true;
    });
  }, [rawLogs, dateFrom, dateTo, statusScope]);

  const overallCounts = useMemo(() => {
    let absent = 0;
    let excused = 0;
    let late = 0;
    let present = 0;
    const studentIds = new Set<number>();
    const classIds = new Set<number>();

    for (const item of filteredLogs) {
      studentIds.add(item.studentId);
      classIds.add(item.classId);
      if (item.status === 'absent') absent++;
      else if (item.status === 'excused') excused++;
      else if (item.status === 'late') late++;
      else if (item.status === 'present') present++;
    }

    return {
      total: filteredLogs.length,
      absent,
      excused,
      late,
      present,
      uniqueStudents: studentIds.size,
      uniqueClasses: classIds.size,
    };
  }, [filteredLogs]);

  const buildStudentSummaries = (items: AttendanceLogItem[]) => {
    const map = new Map<string, StudentSummaryRow>();
    for (const item of items) {
      const key = `${item.classId}:${item.studentId}`;
      const existing = map.get(key) || {
        studentId: item.studentId,
        studentName: item.studentName,
        studentCode: item.studentCode,
        guardianPhone: item.guardianPhone,
        classId: item.classId,
        className: item.className,
        absentCount: 0,
        excusedCount: 0,
        lateCount: 0,
        presentCount: 0,
        lastDate: item.date,
      };
      if (item.status === 'absent') existing.absentCount++;
      else if (item.status === 'excused') existing.excusedCount++;
      else if (item.status === 'late') existing.lateCount++;
      else if (item.status === 'present') existing.presentCount++;
      if (item.date > existing.lastDate) existing.lastDate = item.date;
      map.set(key, existing);
    }

    return Array.from(map.values()).sort((a, b) => {
      const totalA = a.absentCount * 3 + a.lateCount + a.excusedCount;
      const totalB = b.absentCount * 3 + b.lateCount + b.excusedCount;
      if (totalB !== totalA) return totalB - totalA;
      return a.studentName.localeCompare(b.studentName, 'ar');
    });
  };

  const groupedSections: GroupedClassSection[] = useMemo(() => {
    const classLookup = new Map(classes.map((c) => [c.id, c]));
    const grouped = new Map<number, AttendanceLogItem[]>();

    for (const item of filteredLogs) {
      const arr = grouped.get(item.classId) || [];
      arr.push(item);
      grouped.set(item.classId, arr);
    }

    const sections: GroupedClassSection[] = [];
    for (const [classId, items] of grouped.entries()) {
      const clsMeta = classLookup.get(classId);
      let absent = 0;
      let excused = 0;
      let late = 0;
      let present = 0;
      for (const r of items) {
        if (r.status === 'absent') absent++;
        else if (r.status === 'excused') excused++;
        else if (r.status === 'late') late++;
        else if (r.status === 'present') present++;
      }

      sections.push({
        classId,
        className: clsMeta?.name || items[0]?.className || 'قسم غير محدد',
        gradeLevel: clsMeta?.gradeLevel || items[0]?.gradeLevel || '',
        logs: items,
        studentSummaries: buildStudentSummaries(items),
        counts: { absent, excused, late, present },
      });
    }

    return sections.sort((a, b) =>
      a.className.localeCompare(b.className, 'ar')
    );
  }, [filteredLogs, classes]);

  const flatStudentSummaries = useMemo(
    () => buildStudentSummaries(filteredLogs),
    [filteredLogs]
  );

  const selectedClassName =
    scopeMode === 'single'
      ? classes.find((c) => String(c.id) === selectedClassId)?.name || 'القسم المحدد'
      : 'جميع أقسام المتوسطة';

  const periodDescription = useMemo(() => {
    if (dateFrom && dateTo) {
      if (dateFrom === dateTo) return `بتاريخ: ${formatArabicDate(dateFrom)}`;
      return `من ${formatArabicDate(dateFrom)} إلى ${formatArabicDate(dateTo)}`;
    }
    if (dateFrom) return `ابتداءً من ${formatArabicDate(dateFrom)}`;
    if (dateTo) return `إلى غاية ${formatArabicDate(dateTo)}`;
    return 'كامل الفترة المسجلة';
  }, [dateFrom, dateTo]);

  const scopeStatusDescription =
    statusScope === 'absences_all'
      ? 'الغيابات والتأخرات والتبريرات'
      : statusScope === 'absent'
      ? 'الغيابات غير المبررة فقط'
      : statusScope === 'excused'
      ? 'الغيابات المبررة فقط'
      : statusScope === 'late'
      ? 'التأخرات فقط'
      : 'كافة السجلات (بما فيها الحضور)';

  const handlePrintReport = () => {
    if (typeof window === 'undefined') return;
    document.body.classList.add('printing-absence-report');

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      document.body.classList.remove('printing-absence-report');
      window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup);
    requestAnimationFrame(() => {
      window.print();
      setTimeout(cleanup, 1200);
    });
  };

  if (!isOpen) return null;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const schoolStartYear = currentMonth >= 9 ? currentYear : currentYear - 1;
  const schoolYearText = `${schoolStartYear + 1}/${schoolStartYear}`;
  const todaySlash = `${currentYear}/${String(currentMonth).padStart(
    2,
    '0'
  )}/${String(now.getDate()).padStart(2, '0')}`;

  const renderReportSheet = (isPrintPortal: boolean) => (
    <div
      className={
        isPrintPortal
          ? 'bg-white text-black p-2 space-y-5 text-[12px] leading-relaxed'
          : 'border border-slate-300 rounded-xl p-6 sm:p-8 bg-white text-black space-y-5 text-[12px] leading-relaxed shadow-xs'
      }
      dir="rtl"
    >
      {/* Official Algerian School Letterhead */}
      <div className="text-center space-y-1">
        <div className="text-[13px] font-bold">
          الجمهورية الجزائرية الديمقراطية الشعبية
        </div>
        <div className="text-[13px] font-bold">وزارة التربية الوطنية</div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-3 text-[12px] font-semibold">
        <div className="space-y-1 text-right">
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
        </div>
        <div className="space-y-1 text-left tabular-nums">
          <div>
            السنة الدراسية : <span dir="ltr">{schoolYearText}</span>
          </div>
          <div>
            تاريخ الاستخراج : <span dir="ltr">{todaySlash}</span>
          </div>
        </div>
      </div>

      {/* Report Title & Scope */}
      <div className="text-center space-y-1 py-1">
        <h2 className="text-base font-bold text-black">
          {layoutMode === 'summary'
            ? `التقرير الإحصائي للغيابات — ${selectedClassName}`
            : `كشف تفصيلي لغيابات التلاميذ — ${selectedClassName}`}
        </h2>
        <div className="text-[11px] text-slate-700 font-medium">
          {periodDescription} · {scopeStatusDescription}
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 border border-slate-300 rounded-lg p-2.5 bg-slate-50/70 tabular-nums text-center">
        <div>
          <div className="text-[10px] text-slate-600">إجمالي السجلات</div>
          <div className="text-sm font-bold text-black">
            {overallCounts.total}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-600">غياب غير مبرر</div>
          <div className="text-sm font-bold text-rose-800">
            {overallCounts.absent}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-600">غياب مبرر</div>
          <div className="text-sm font-bold text-sky-800">
            {overallCounts.excused}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-600">تأخرات</div>
          <div className="text-sm font-bold text-amber-800">
            {overallCounts.late}
          </div>
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-300 rounded-lg text-slate-600">
          لا توجد سجلات مطابقة لنطاق التقرير المحدد.
        </div>
      ) : scopeMode === 'all' && groupByClass ? (
        <div className="space-y-6">
          {groupedSections.map((section, idx) => (
            <section
              key={section.classId}
              className={
                pageBreakPerClass && idx > 0 ? 'break-before-page pt-2' : ''
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 border border-slate-300 border-b-0 px-3 py-2 rounded-t-md">
                <div className="font-bold text-[12px] text-black">
                  القسم: {section.className}{' '}
                  {section.gradeLevel ? `(${section.gradeLevel})` : ''}
                </div>
                <div className="text-[11px] font-semibold text-slate-800 tabular-nums">
                  غير مبرر: {section.counts.absent} · مبرر:{' '}
                  {section.counts.excused} · متأخر: {section.counts.late}
                </div>
              </div>

              {layoutMode === 'summary' ? (
                <table className="w-full border-collapse border border-slate-300 text-[11px] text-right">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="border border-slate-300 py-1.5 px-2 w-8 text-center">
                        #
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2">
                        اسم ولقب التلميذ
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2">
                        الرمز
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2 text-center">
                        غائب
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2 text-center">
                        مبرر
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2 text-center">
                        متأخر
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2">
                        آخر تاريخ
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2">
                        هاتف الولي
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {section.studentSummaries.map((st, rowIdx) => (
                      <tr key={st.studentId} className="break-inside-avoid">
                        <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">
                          {rowIdx + 1}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 font-semibold">
                          {st.studentName}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 tabular-nums">
                          {st.studentCode}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center font-bold tabular-nums">
                          {st.absentCount}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">
                          {st.excusedCount}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">
                          {st.lateCount}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 tabular-nums">
                          {st.lastDate}
                        </td>
                        <td
                          className="border border-slate-300 py-1.5 px-2 tabular-nums"
                          dir="ltr"
                        >
                          {st.guardianPhone || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full border-collapse border border-slate-300 text-[11px] text-right">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="border border-slate-300 py-1.5 px-2 w-8 text-center">
                        #
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2">
                        التلميذ
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2">
                        التاريخ والحصة
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2">
                        المادة / الأستاذ
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2">
                        الحالة
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2">
                        التبرير / الملاحظة
                      </th>
                      <th className="border border-slate-300 py-1.5 px-2">
                        هاتف الولي
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {section.logs.map((row, rowIdx) => (
                      <tr key={row.id} className="break-inside-avoid">
                        <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">
                          {rowIdx + 1}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2">
                          <div className="font-semibold">{row.studentName}</div>
                          <div className="text-[10px] text-slate-600 tabular-nums">
                            {row.studentCode}
                          </div>
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 tabular-nums">
                          <div>{row.date}</div>
                          <div className="text-[10px]" dir="ltr">
                            {row.period}
                          </div>
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2">
                          <div>{row.subject || '—'}</div>
                          <div className="text-[10px] text-slate-600">
                            {row.recordedByName}
                          </div>
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 font-semibold">
                          {STATUS_LABELS[row.status] || row.status}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2">
                          {row.justification || '—'}
                        </td>
                        <td
                          className="border border-slate-300 py-1.5 px-2 tabular-nums"
                          dir="ltr"
                        >
                          {row.guardianPhone || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          ))}
        </div>
      ) : layoutMode === 'summary' ? (
        <table className="w-full border-collapse border border-slate-300 text-[11px] text-right">
          <thead className="bg-slate-50">
            <tr>
              <th className="border border-slate-300 py-1.5 px-2 w-8 text-center">
                #
              </th>
              <th className="border border-slate-300 py-1.5 px-2">
                اسم ولقب التلميذ
              </th>
              {scopeMode === 'all' && (
                <th className="border border-slate-300 py-1.5 px-2">القسم</th>
              )}
              <th className="border border-slate-300 py-1.5 px-2 text-center">
                غائب
              </th>
              <th className="border border-slate-300 py-1.5 px-2 text-center">
                مبرر
              </th>
              <th className="border border-slate-300 py-1.5 px-2 text-center">
                متأخر
              </th>
              <th className="border border-slate-300 py-1.5 px-2">آخر تاريخ</th>
              <th className="border border-slate-300 py-1.5 px-2">
                هاتف الولي
              </th>
            </tr>
          </thead>
          <tbody>
            {flatStudentSummaries.map((st, rowIdx) => (
              <tr
                key={`${st.classId}-${st.studentId}`}
                className="break-inside-avoid"
              >
                <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">
                  {rowIdx + 1}
                </td>
                <td className="border border-slate-300 py-1.5 px-2">
                  <div className="font-semibold">{st.studentName}</div>
                  <div className="text-[10px] text-slate-600 tabular-nums">
                    {st.studentCode}
                  </div>
                </td>
                {scopeMode === 'all' && (
                  <td className="border border-slate-300 py-1.5 px-2">
                    {st.className}
                  </td>
                )}
                <td className="border border-slate-300 py-1.5 px-2 text-center font-bold tabular-nums">
                  {st.absentCount}
                </td>
                <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">
                  {st.excusedCount}
                </td>
                <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">
                  {st.lateCount}
                </td>
                <td className="border border-slate-300 py-1.5 px-2 tabular-nums">
                  {st.lastDate}
                </td>
                <td
                  className="border border-slate-300 py-1.5 px-2 tabular-nums"
                  dir="ltr"
                >
                  {st.guardianPhone || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="w-full border-collapse border border-slate-300 text-[11px] text-right">
          <thead className="bg-slate-50">
            <tr>
              <th className="border border-slate-300 py-1.5 px-2 w-8 text-center">
                #
              </th>
              <th className="border border-slate-300 py-1.5 px-2">التلميذ</th>
              {scopeMode === 'all' && (
                <th className="border border-slate-300 py-1.5 px-2">القسم</th>
              )}
              <th className="border border-slate-300 py-1.5 px-2">
                التاريخ والحصة
              </th>
              <th className="border border-slate-300 py-1.5 px-2">
                المادة / الأستاذ
              </th>
              <th className="border border-slate-300 py-1.5 px-2">الحالة</th>
              <th className="border border-slate-300 py-1.5 px-2">
                التبرير / الملاحظة
              </th>
              <th className="border border-slate-300 py-1.5 px-2">
                هاتف الولي
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.map((row, rowIdx) => (
              <tr key={row.id} className="break-inside-avoid">
                <td className="border border-slate-300 py-1.5 px-2 text-center tabular-nums">
                  {rowIdx + 1}
                </td>
                <td className="border border-slate-300 py-1.5 px-2">
                  <div className="font-semibold">{row.studentName}</div>
                  <div className="text-[10px] text-slate-600 tabular-nums">
                    {row.studentCode}
                  </div>
                </td>
                {scopeMode === 'all' && (
                  <td className="border border-slate-300 py-1.5 px-2">
                    {row.className}
                  </td>
                )}
                <td className="border border-slate-300 py-1.5 px-2 tabular-nums">
                  <div>{row.date}</div>
                  <div className="text-[10px]" dir="ltr">
                    {row.period}
                  </div>
                </td>
                <td className="border border-slate-300 py-1.5 px-2">
                  <div>{row.subject || '—'}</div>
                  <div className="text-[10px] text-slate-600">
                    {row.recordedByName}
                  </div>
                </td>
                <td className="border border-slate-300 py-1.5 px-2 font-semibold">
                  {STATUS_LABELS[row.status] || row.status}
                </td>
                <td className="border border-slate-300 py-1.5 px-2">
                  {row.justification || '—'}
                </td>
                <td
                  className="border border-slate-300 py-1.5 px-2 tabular-nums"
                  dir="ltr"
                >
                  {row.guardianPhone || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Official Signature Footer */}
      <div className="flex items-start justify-between gap-8 pt-6 pb-2 text-[12px] font-semibold break-inside-avoid">
        <div className="text-center space-y-8 min-w-[160px]">
          <div>مستشار(ة) التربية</div>
          <div className="text-[10px] text-slate-500">الإمضاء والختم</div>
        </div>
        <div className="text-center space-y-1.5 min-w-[200px]">
          <div className="tabular-nums">
            حرر في : {docCity.trim() || '..........'} بتاريخ :{' '}
            <span dir="ltr">{todaySlash}</span>
          </div>
          <div className="font-bold">مدير(ة) المؤسسة</div>
          <div className="text-[10px] text-slate-500 pt-5">
            الاسم واللقب مع الإمضاء والختم
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-backdrop-in">
        <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl my-auto shadow-2xl animate-modal-in flex flex-col max-h-[92vh] overflow-hidden">
          {/* Modal Header */}
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-100 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                <Printer className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-slate-900 truncate">
                  إعداد وطباعة تقارير الغيابات
                </h3>
                <p className="text-xs text-slate-500 truncate">
                  طباعة كشوف الغيابات لقسم محدد أو لكل أقسام المتوسطة بترويسة
                  رسمية جاهزة للطباعة
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Controls + Preview Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* Configuration Controls */}
            <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Class Scope Selector */}
                <div className="lg:col-span-5 space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Layers className="w-3.5 h-3.5 text-teal-700" />
                    <span>نطاق الأقسام</span>
                  </label>
                  <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setScopeMode('all')}
                      className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                        scopeMode === 'all'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      كل الأقسام ({classes.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setScopeMode('single')}
                      className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                        scopeMode === 'single'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      حسب القسم
                    </button>
                  </div>
                  {scopeMode === 'single' && (
                    <select
                      value={selectedClassId}
                      onChange={(e) => setSelectedClassId(e.target.value)}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name} · {c.gradeLevel}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Date Range & Presets */}
                <div className="lg:col-span-7 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Calendar className="w-3.5 h-3.5 text-teal-700" />
                      <span>الفترة الزمنية</span>
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'today', label: 'اليوم' },
                          { id: 'week', label: 'آخر 7 أيام' },
                          { id: 'month', label: 'هذا الشهر' },
                          { id: 'all', label: 'كل التواريخ' },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => applyDatePreset(p.id)}
                          className="px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-lg transition-colors cursor-pointer"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 h-10">
                      <span className="text-xs text-slate-500 shrink-0">
                        من:
                      </span>
                      <input
                        type="date"
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                        className="w-full text-xs bg-transparent focus:outline-none tabular-nums"
                      />
                    </div>
                    <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 h-10">
                      <span className="text-xs text-slate-500 shrink-0">
                        إلى:
                      </span>
                      <input
                        type="date"
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                        className="w-full text-xs bg-transparent focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Status + Format Controls */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-slate-200/70">
                <div className="lg:col-span-7 space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Filter className="w-3.5 h-3.5 text-teal-700" />
                    <span>الحالات المشمولة</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
                    {(
                      [
                        { id: 'absences_all', label: 'كل الغيابات والتأخرات' },
                        { id: 'absent', label: 'غير مبرر فقط' },
                        { id: 'excused', label: 'مبرر فقط' },
                        { id: 'late', label: 'متأخر فقط' },
                        { id: 'all', label: 'الكل مع الحضور' },
                      ] as Array<{ id: ReportStatusScope; label: string }>
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setStatusScope(st.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                          statusScope === st.id
                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <FileText className="w-3.5 h-3.5 text-teal-700" />
                    <span>نوع التقرير</span>
                  </label>
                  <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setLayoutMode('detailed')}
                      className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                        layoutMode === 'detailed'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      تفصيلي بالحصص
                    </button>
                    <button
                      type="button"
                      onClick={() => setLayoutMode('summary')}
                      className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                        layoutMode === 'summary'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ملخص حسب التلميذ
                    </button>
                  </div>
                </div>
              </div>

              {/* Grouping + Letterhead Settings */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/70">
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
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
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
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    البلدية (حرر في)
                  </label>
                  <input
                    type="text"
                    value={docCity}
                    onChange={(e) => {
                      setDocCity(e.target.value);
                      localStorage.setItem('hader_doc_city', e.target.value);
                    }}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              {scopeMode === 'all' && (
                <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={groupByClass}
                      onChange={(e) => setGroupByClass(e.target.checked)}
                      className="w-4 h-4 accent-teal-700 rounded cursor-pointer"
                    />
                    <span className="font-medium">
                      تجميع الجداول حسب كل قسم على حدة
                    </span>
                  </label>
                  {groupByClass && (
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pageBreakPerClass}
                        onChange={(e) => setPageBreakPerClass(e.target.checked)}
                        className="w-4 h-4 accent-teal-700 rounded cursor-pointer"
                      />
                      <span className="font-medium">
                        بدء كل قسم في صفحة A4 مستقلة عند الطباعة
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                {error}
              </div>
            )}

            {/* Live Printable Document Preview */}
            {loading ? (
              <div className="h-64 rounded-2xl border border-slate-200 bg-slate-50 animate-pulse flex items-center justify-center text-xs text-slate-500">
                جاري تجهيز بيانات التقرير...
              </div>
            ) : (
              renderReportSheet(false)
            )}
          </div>

          {/* Modal Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50/70 shrink-0">
            <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
              <span>
                الأقسام المشمولة:{' '}
                <strong className="text-slate-900">
                  {overallCounts.uniqueClasses}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                التلاميذ:{' '}
                <strong className="text-slate-900">
                  {overallCounts.uniqueStudents}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                إجمالي السجلات:{' '}
                <strong className="text-slate-900">
                  {overallCounts.total}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchReportLogs}
                disabled={loading}
                className="h-10 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                />
                <span>تحديث</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 text-xs font-medium text-slate-700 hover:bg-slate-200/70 rounded-xl cursor-pointer"
              >
                إغلاق
              </button>
              <button
                type="button"
                onClick={handlePrintReport}
                disabled={loading || filteredLogs.length === 0}
                className="h-10 px-5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-[0_1px_3px_rgba(15,118,110,0.3)] active:scale-[0.985]"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة التقرير</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-page A4 Print Portal */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            id="printable-absence-report-root"
            className="hidden print:block"
          >
            {renderReportSheet(true)}
          </div>,
          document.body
        )}
    </>
  );
}
