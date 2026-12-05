import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  Printer,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AttendanceLogItem,
  AttendanceStatus,
  ClassItem,
} from '../types.ts';
import {
  apiRequest,
  exportLogsToCsv,
  formatArabicDate,
  STATUS_LABELS,
} from '../lib/api.ts';
import {
  AbsenceReportModal,
  type ReportStatusScope,
} from './AbsenceReportModal.tsx';

interface AbsenceLogsViewProps {
  classes: ClassItem[];
  initialSearch?: string;
  initialClassId?: number | null;
  initialDate?: string;
  canJustify?: boolean;
  onDataUpdated: () => void;
}

const JUSTIFICATION_PRESETS = [
  'شهادة طبية',
  'عذر عائلي مقبول',
  'مراجعة إدارية',
  'ظرف طارئ',
  'غير مبرر',
];

export function AbsenceLogsView({
  classes,
  initialSearch = '',
  initialClassId = null,
  initialDate = '',
  canJustify = true,
  onDataUpdated,
}: AbsenceLogsViewProps) {
  const [logs, setLogs] = useState<AttendanceLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dateFilter, setDateFilter] = useState<string>(initialDate);
  const [classFilter, setClassFilter] = useState<string>(
    initialClassId ? String(initialClassId) : 'all'
  );
  const [statusFilter, setStatusFilter] = useState<string>(
    initialClassId || initialDate ? 'all' : 'absent'
  );
  const [search, setSearch] = useState<string>(initialSearch);

  const [editingRecord, setEditingRecord] = useState<AttendanceLogItem | null>(
    null
  );
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('excused');
  const [editJustification, setEditJustification] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);

  useEffect(() => {
    if (initialSearch) {
      setSearch(initialSearch);
      setStatusFilter('all');
    }
  }, [initialSearch]);

  useEffect(() => {
    if (initialClassId || initialDate) {
      if (initialClassId) setClassFilter(String(initialClassId));
      if (initialDate) setDateFilter(initialDate);
      setStatusFilter('all');
    }
  }, [initialClassId, initialDate]);

  const fetchLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (dateFilter) params.set('date', dateFilter);
      if (classFilter !== 'all') params.set('classId', classFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiRequest<{ logs: AttendanceLogItem[] }>(
        `/api/attendance/logs?${params.toString()}`
      );
      setLogs(res.logs);
    } catch (err: any) {
      setError(err.message || 'تعذر تحميل سجل الغيابات.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [dateFilter, classFilter, statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchLogs();
  };

  const openEditor = (item: AttendanceLogItem) => {
    setEditingRecord(item);
    setEditStatus(item.status);
    setEditJustification(item.justification || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setSavingEdit(true);
    try {
      await apiRequest(`/api/attendance/records/${editingRecord.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editStatus,
          justification: editJustification,
        }),
      });
      setEditingRecord(null);
      await fetchLogs();
      onDataUpdated();
    } catch (err: any) {
      setError(err.message || 'تعذر حفظ التعديل.');
    } finally {
      setSavingEdit(false);
    }
  };

  const renderStatus = (status: string) => {
    if (status === 'absent') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>غائب</span>
        </span>
      );
    }
    if (status === 'late') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>متأخر</span>
        </span>
      );
    }
    if (status === 'excused') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 whitespace-nowrap">
          <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
          <span>غائب مبرر</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>حاضر</span>
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="surface-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {[
              { id: 'all', label: 'الكل' },
              { id: 'absent', label: 'غائب' },
              { id: 'late', label: 'متأخر' },
              { id: 'excused', label: 'مبرر' },
              { id: 'present', label: 'حاضر' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs text-slate-500 tabular-nums">
              {logs.length} سجل
            </span>
            <button
              type="button"
              onClick={() => setShowPrintModal(true)}
              className="h-9 px-3.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-[0_1px_2px_rgba(15,118,110,0.25)] active:scale-[0.98]"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة تقرير الغيابات</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportLogsToCsv(
                  logs,
                  `attendance-logs-${dateFilter || 'all'}.csv`
                )
              }
              disabled={logs.length === 0}
              className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير CSV</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <form onSubmit={handleSearchSubmit} className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم التلميذ أو الرمز..."
              className="w-full h-10 pr-10 pl-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 transition-all"
            />
          </form>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="تصفية حسب القسم"
            className="h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 transition-all"
          >
            <option value="all">جميع الأقسام</option>
            {classes.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="تصفية حسب التاريخ"
              className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 tabular-nums transition-all"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="h-10 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl whitespace-nowrap cursor-pointer"
              >
                الكل
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {/* Logs Table */}
      <div className="surface-card overflow-hidden">
        <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
          <table className="w-full text-right border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-slate-200 bg-slate-50/95 backdrop-blur-xs text-xs font-semibold text-slate-500">
                <th className="py-3 px-4">التلميذ</th>
                <th className="py-3 px-4">القسم</th>
                <th className="py-3 px-4">التاريخ والحصة</th>
                <th className="py-3 px-4">الحالة</th>
                <th className="py-3 px-4">التبرير / الملاحظة</th>
                <th className="py-3 px-4">مسجل من طرف</th>
                <th className="py-3 px-4">هاتف الولي</th>
                {canJustify && <th className="py-3 px-4 text-left">تعديل</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                [1, 2, 3, 4, 5].map((i) => (
                  <tr key={i}>
                    <td colSpan={canJustify ? 8 : 7} className="py-3.5 px-4">
                      <div className="h-5 bg-slate-100 rounded-lg animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={canJustify ? 8 : 7}
                    className="py-12 text-center text-sm text-slate-500"
                  >
                    لا توجد سجلات مطابقة لمعايير التصفية الحالية.
                  </td>
                </tr>
              ) : (
                logs.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {item.studentName}
                      </div>
                      <div className="text-xs text-slate-400 font-mono-num">
                        {item.studentCode}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <div>{item.className}</div>
                      <div className="text-xs text-slate-400">{item.subject}</div>
                    </td>
                    <td className="py-3 px-4 tabular-nums">
                      <div className="text-slate-800 text-xs font-medium">
                        {formatArabicDate(item.date)}
                      </div>
                      <div className="text-xs text-slate-400" dir="ltr">
                        {item.period}
                      </div>
                    </td>
                    <td className="py-3 px-4">{renderStatus(item.status)}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-[200px] truncate">
                      {item.justification || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <div>{item.recordedByName}</div>
                      {item.isDutyCover && item.absentTeacherName && (
                        <div className="text-[11px] text-rose-700 mt-0.5">
                          عن الأستاذ: {item.absentTeacherName}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 font-mono-num">
                      <span dir="ltr">{item.guardianPhone || '—'}</span>
                    </td>
                    {canJustify && (
                      <td className="py-3 px-4 text-left">
                        <button
                          type="button"
                          onClick={() => openEditor(item)}
                          className="px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                        >
                          تبرير / تعديل
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit / Justification Modal */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5 shadow-xl animate-modal-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  تحديث حالة الغياب والتبرير
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingRecord.studentName} · {editingRecord.className}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  الحالة الجديدة
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    ['present', 'absent', 'late', 'excused'] as AttendanceStatus[]
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setEditStatus(st)}
                      className={`h-10 px-3 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                        editStatus === st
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
                  مبرر الغياب أو الملاحظة
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {JUSTIFICATION_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setEditJustification(preset)}
                      className="px-2.5 py-1 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={editJustification}
                  onChange={(e) => setEditJustification(e.target.value)}
                  placeholder="أدخل تفاصيل التبرير..."
                  className="w-full h-10 px-3 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="h-10 px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="h-10 px-5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer disabled:opacity-60 active:scale-[0.985]"
                >
                  {savingEdit ? 'جاري الحفظ...' : 'حفظ التحديث'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AbsenceReportModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        classes={classes}
        initialClassId={classFilter}
        initialDateFrom={dateFilter}
        initialDateTo={dateFilter}
        initialStatusScope={
          (['absent', 'late', 'excused', 'all'].includes(statusFilter)
            ? statusFilter
            : 'absences_all') as ReportStatusScope
        }
      />
    </div>
  );
}
