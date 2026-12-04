import { useEffect, useState } from 'react';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Smartphone,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ClassItem, StudentItem, TeacherAccountItem } from '../types.ts';
import {
  ABSENCE_ESCALATION_META,
  apiRequest,
  MIDDLE_SCHOOL_GRADES,
} from '../lib/api.ts';
import {
  downloadStudentTemplateExcel,
  exportStudentsToCsv,
  exportStudentsToExcel,
  parseStudentSpreadsheet,
  type ParsedStudentImportRow,
} from '../lib/student-sheets.ts';

interface ClassesViewProps {
  classes: ClassItem[];
  teachers: TeacherAccountItem[];
  onRefreshClasses: () => Promise<void>;
  onNavigateTeachers: () => void;
  openCreateModalTrigger: number;
}

export function ClassesView({
  classes,
  teachers,
  onRefreshClasses,
  onNavigateTeachers,
  openCreateModalTrigger,
}: ClassesViewProps) {
  const [selectedClassId, setSelectedClassId] = useState<number | null>(
    classes[0]?.id || null
  );
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gradeFilter, setGradeFilter] = useState<string>('all');

  // Create / Edit class modal
  const [showClassModal, setShowClassModal] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassItem | null>(null);
  const [clsName, setClsName] = useState('');
  const [clsGrade, setClsGrade] = useState('');
  const [clsRoom, setClsRoom] = useState('');
  const [savingClass, setSavingClass] = useState(false);

  // Add student modal
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [studentMode, setStudentMode] = useState<'single' | 'bulk' | 'excel'>(
    'single'
  );
  const [stName, setStName] = useState('');
  const [stCode, setStCode] = useState('');
  const [stGuardian, setStGuardian] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [bulkNames, setBulkNames] = useState('');
  const [importedRows, setImportedRows] = useState<ParsedStudentImportRow[]>(
    []
  );
  const [importFileName, setImportFileName] = useState('');
  const [importFormat, setImportFormat] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [savingStudent, setSavingStudent] = useState(false);

  useEffect(() => {
    if (openCreateModalTrigger > 0) {
      openCreateClassModal();
    }
  }, [openCreateModalTrigger]);

  useEffect(() => {
    if (classes.length > 0 && !classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(classes[0].id);
    } else if (classes.length === 0) {
      setSelectedClassId(null);
      setStudents([]);
    }
  }, [classes, selectedClassId]);

  const loadStudents = async (classId: number) => {
    setLoadingStudents(true);
    setError(null);
    try {
      const res = await apiRequest<{ students: StudentItem[] }>(
        `/api/classes/${classId}/students`
      );
      setStudents(res.students);
    } catch (err: any) {
      setError(err.message || 'تعذر تحميل قائمة التلاميذ.');
    } finally {
      setLoadingStudents(false);
    }
  };

  useEffect(() => {
    if (selectedClassId) {
      loadStudents(selectedClassId);
    }
  }, [selectedClassId]);

  const filteredClasses =
    gradeFilter === 'all'
      ? classes
      : classes.filter((c) => c.gradeLevel === gradeFilter);

  const selectedClass = classes.find((c) => c.id === selectedClassId) || null;

  const openCreateClassModal = () => {
    setEditingClass(null);
    setClsName('');
    setClsGrade(MIDDLE_SCHOOL_GRADES[0]);
    setClsRoom('');
    setShowClassModal(true);
  };

  const openEditClassModal = (cls: ClassItem) => {
    setEditingClass(cls);
    setClsName(cls.name);
    setClsGrade(cls.gradeLevel);
    setClsRoom(cls.room);
    setShowClassModal(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingClass(true);
    setError(null);
    try {
      if (editingClass) {
        await apiRequest(`/api/classes/${editingClass.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: clsName,
            gradeLevel: clsGrade,
            room: clsRoom,
          }),
        });
      } else {
        const res = await apiRequest<{ classItem: ClassItem }>('/api/classes', {
          method: 'POST',
          body: JSON.stringify({
            name: clsName,
            gradeLevel: clsGrade,
            room: clsRoom,
          }),
        });
        setSelectedClassId(res.classItem.id);
      }
      setShowClassModal(false);
      await onRefreshClasses();
    } catch (err: any) {
      setError(err.message || 'تعذر حفظ بيانات القسم.');
    } finally {
      setSavingClass(false);
    }
  };

  const handleDeleteClass = async (classId: number) => {
    try {
      await apiRequest(`/api/classes/${classId}`, { method: 'DELETE' });
      await onRefreshClasses();
    } catch (err: any) {
      setError(err.message || 'تعذر حذف القسم.');
    }
  };

  const openAddStudentModal = (initialMode: 'single' | 'bulk' | 'excel' = 'single') => {
    setStudentMode(initialMode);
    setStName('');
    setStCode('');
    setStGuardian('');
    setStPhone('');
    setBulkNames('');
    setImportedRows([]);
    setImportFileName('');
    setImportFormat('');
    setImportError(null);
    setParsingFile(false);
    setShowStudentModal(true);
  };

  const handleSpreadsheetSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setParsingFile(true);
    setImportError(null);
    setImportedRows([]);
    setImportFileName(file.name);
    setImportFormat('');

    try {
      const result = await parseStudentSpreadsheet(file);
      setImportedRows(result.rows);
      setImportFormat(result.detectedFormat);
    } catch (err: any) {
      setImportError(
        err?.message || 'تعذر قراءة الملف. تأكد من أنه ملف Excel أو CSV صالح.'
      );
    } finally {
      setParsingFile(false);
    }
  };

  const handleAddStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) return;

    if (studentMode === 'excel' && importedRows.length === 0) {
      setImportError('يرجى اختيار ملف Excel أو CSV يحتوي على أسماء التلاميذ أولاً.');
      return;
    }

    setSavingStudent(true);
    setError(null);
    try {
      const payload =
        studentMode === 'single'
          ? {
              students: [
                {
                  fullName: stName,
                  studentCode: stCode,
                  guardianName: stGuardian,
                  guardianPhone: stPhone,
                },
              ],
            }
          : studentMode === 'bulk'
          ? {
              students: bulkNames
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean)
                .map((name) => ({ fullName: name })),
            }
          : {
              students: importedRows,
            };

      await apiRequest(`/api/classes/${selectedClassId}/students`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setStName('');
      setStCode('');
      setStGuardian('');
      setStPhone('');
      setBulkNames('');
      setImportedRows([]);
      setImportFileName('');
      setImportFormat('');
      setImportError(null);
      setShowStudentModal(false);
      await Promise.all([loadStudents(selectedClassId), onRefreshClasses()]);
    } catch (err: any) {
      setError(err.message || 'تعذر إضافة التلاميذ.');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleDeleteStudent = async (studentId: number) => {
    if (!selectedClassId) return;
    try {
      await apiRequest(`/api/students/${studentId}`, { method: 'DELETE' });
      await Promise.all([loadStudents(selectedClassId), onRefreshClasses()]);
    } catch (err: any) {
      setError(err.message || 'تعذر حذف التلميذ.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Classes Management Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              إدارة الأقسام الدراسية وقوائم التلاميذ
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              أنشئ أقسام المتوسطة وأضف قوائم التلاميذ هنا، ويتم إسناد الأقسام
              لكل أستاذ من تبويب الأساتذة.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onNavigateTeachers}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            إسناد الأقسام للأساتذة ({teachers.length})
          </button>
          <button
            type="button"
            onClick={openCreateClassModal}
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>قسم جديد</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Classes List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                أقسام المتوسطة ({filteredClasses.length})
              </h3>
            </div>
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setGradeFilter('all')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  gradeFilter === 'all'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                الكل
              </button>
              {MIDDLE_SCHOOL_GRADES.map((g, idx) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGradeFilter(g)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    gradeFilter === g
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {idx + 1} متوسط
                </button>
              ))}
            </div>
          </div>
          {filteredClasses.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {classes.length === 0
                ? 'لا توجد أقسام بعد. أضف قسماً للبدء.'
                : 'لا توجد أقسام مسجلة في هذا المستوى.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredClasses.map((cls) => {
                const isSelected = cls.id === selectedClassId;
                return (
                  <div
                    key={cls.id}
                    onClick={() => setSelectedClassId(cls.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        setSelectedClassId(cls.id);
                      }
                    }}
                    className={`p-4 cursor-pointer transition-colors ${
                      isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {cls.name}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-1.5">
                          <span>{cls.gradeLevel}</span>
                          {cls.room && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{cls.room}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-slate-600 tabular-nums shrink-0">
                        {cls.studentCount} تلميذ
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Class Roster */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {!selectedClass ? (
            <div className="p-12 text-center text-sm text-slate-500">
              اختر قسماً لعرض قائمة التلاميذ وإحصائياتهم.
            </div>
          ) : (
            <>
              <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    {selectedClass.name}
                  </h3>
                  <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                    <span>{selectedClass.gradeLevel}</span>
                    {selectedClass.room && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{selectedClass.room}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportStudentsToExcel(students, selectedClass.name)
                    }
                    disabled={students.length === 0}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    title="تصدير قائمة التلاميذ إلى ملف Excel"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700" />
                    <span>تصدير Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportStudentsToCsv(students, selectedClass.name)
                    }
                    disabled={students.length === 0}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    title="تصدير قائمة التلاميذ إلى ملف CSV"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-600" />
                    <span>تصدير CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddStudentModal('excel')}
                    className="px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>استيراد Excel / CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddStudentModal('single')}
                    className="px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>إضافة تلاميذ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditClassModal(selectedClass)}
                    className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                    title="تعديل بيانات القسم"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteClass(selectedClass.id)}
                    className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    title="حذف القسم"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">الرمز</th>
                      <th className="py-2.5 px-4">اسم التلميذ</th>
                      <th className="py-2.5 px-4">ولي الأمر</th>
                      <th className="py-2.5 px-4">غيابات</th>
                      <th className="py-2.5 px-4">تأخرات</th>
                      <th className="py-2.5 px-4">مبرر</th>
                      <th className="py-2.5 px-4">ملاحظات التنبيه</th>
                      <th className="py-2.5 px-4 text-left">حذف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {loadingStudents ? (
                      [1, 2, 3, 4].map((i) => (
                        <tr key={i}>
                          <td colSpan={8} className="py-3 px-4">
                            <div className="h-5 bg-slate-100 rounded animate-pulse" />
                          </td>
                        </tr>
                      ))
                    ) : students.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="py-10 text-center text-sm text-slate-500"
                        >
                          <div className="flex flex-col items-center gap-2">
                            <Users className="w-6 h-6 text-slate-300" />
                            <span>لا يوجد تلاميذ في هذا القسم بعد.</span>
                            <button
                              type="button"
                              onClick={() => openAddStudentModal('excel')}
                              className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                            >
                              إضافة أو استيراد قائمة التلاميذ (Excel / CSV)
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      students.map((st) => {
                        const stage = st.escalationStage || 'normal';
                        const absentDays = st.stats.absentDaysCount ?? 0;
                        const stageClass =
                          stage === 'strike_off'
                            ? 'text-rose-800 font-bold'
                            : stage === 'formal_warning'
                            ? 'text-rose-700 font-semibold'
                            : stage === 'notice_2'
                            ? 'text-orange-800 font-semibold'
                            : stage === 'notice_1'
                            ? 'text-amber-700 font-semibold'
                            : 'text-slate-500';
                        return (
                        <tr key={st.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 text-xs text-slate-500 font-mono-num">
                            {st.studentCode}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900">
                            {st.fullName}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            <div>{st.guardianName || '—'}</div>
                            {st.guardianPhone && (
                              <div
                                className="text-slate-400 font-mono-num"
                                dir="ltr"
                              >
                                {st.guardianPhone}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-semibold text-rose-700 tabular-nums">
                            {st.stats.absent}
                          </td>
                          <td className="py-3 px-4 text-amber-700 tabular-nums">
                            {st.stats.late}
                          </td>
                          <td className="py-3 px-4 text-sky-700 tabular-nums">
                            {st.stats.excused}
                          </td>
                          <td className="py-3 px-4 text-xs tabular-nums">
                            {stage === 'normal' ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <span className={stageClass}>
                                {ABSENCE_ESCALATION_META[stage].shortLabel} ({absentDays} ي)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-left">
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(st.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-700 rounded-lg cursor-pointer"
                              title="حذف التلميذ"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create / Edit Class Modal */}
      {showClassModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                {editingClass ? 'تعديل بيانات القسم' : 'إضافة قسم دراسي جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setShowClassModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveClass} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  اسم القسم
                </label>
                <input
                  type="text"
                  required
                  value={clsName}
                  onChange={(e) => setClsName(e.target.value)}
                  placeholder="مثال: الأولى متوسط - 1"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  المستوى الدراسي
                </label>
                <select
                  required
                  value={clsGrade}
                  onChange={(e) => setClsGrade(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                >
                  {MIDDLE_SCHOOL_GRADES.map((grade) => (
                    <option key={grade} value={grade}>
                      {grade}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  القاعة (اختياري)
                </label>
                <input
                  type="text"
                  value={clsRoom}
                  onChange={(e) => setClsRoom(e.target.value)}
                  placeholder="القاعة 104"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowClassModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingClass}
                  className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingClass ? 'جاري الحفظ...' : 'حفظ القسم'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Students Modal (Single, Bulk, or Excel/CSV Import) */}
      {showStudentModal && selectedClass && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  إضافة تلاميذ إلى {selectedClass.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowStudentModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setStudentMode('single')}
                className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  studentMode === 'single'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                تلميذ واحد
              </button>
              <button
                type="button"
                onClick={() => setStudentMode('bulk')}
                className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  studentMode === 'bulk'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                لصق قائمة أسماء
              </button>
              <button
                type="button"
                onClick={() => setStudentMode('excel')}
                className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  studentMode === 'excel'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                ملف Excel / CSV
              </button>
            </div>

            <form onSubmit={handleAddStudents} className="space-y-4">
              {studentMode === 'single' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      الاسم الكامل للتلميذ
                    </label>
                    <input
                      type="text"
                      required
                      value={stName}
                      onChange={(e) => setStName(e.target.value)}
                      placeholder="مثال: أحمد بن عمر"
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        الرمز (اختياري)
                      </label>
                      <input
                        type="text"
                        value={stCode}
                        onChange={(e) => setStCode(e.target.value)}
                        placeholder="26-109"
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        اسم الولي (اختياري)
                      </label>
                      <input
                        type="text"
                        value={stGuardian}
                        onChange={(e) => setStGuardian(e.target.value)}
                        placeholder="عمر بن عمر"
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      هاتف ولي الأمر (اختياري)
                    </label>
                    <input
                      type="tel"
                      value={stPhone}
                      onChange={(e) => setStPhone(e.target.value)}
                      placeholder="0550 12 34 56"
                      dir="ltr"
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700 text-left"
                    />
                  </div>
                </>
              ) : studentMode === 'bulk' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    أسماء التلاميذ (اسم واحد في كل سطر)
                  </label>
                  <textarea
                    rows={6}
                    required
                    value={bulkNames}
                    onChange={(e) => setBulkNames(e.target.value)}
                    placeholder={`ياسين بن علي\nمريم بوزيد\nأمين رحماني`}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-slate-700 font-medium">
                        اختر ملف Excel (`.xlsx` / `.xls`) أو `.csv`
                      </div>
                      <button
                        type="button"
                        onClick={downloadStudentTemplateExcel}
                        className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-white border border-teal-200 hover:bg-teal-50 rounded-md flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" />
                        <span>تحميل نموذج Excel</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      يدعم الأعمدة العربية أو الفرنسية: الرمز، الاسم الكامل (أو
                      اللقب + الاسم)، اسم ولي الأمر، وهاتف الولي.
                    </p>
                    <label className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-slate-300 bg-white hover:border-teal-600 rounded-xl cursor-pointer transition-colors">
                      <Upload className="w-4 h-4 text-teal-700" />
                      <span className="text-xs font-semibold text-slate-800">
                        {parsingFile
                          ? 'جاري قراءة الملف...'
                          : importFileName || 'انقر لاختيار ملف التلاميذ'}
                      </span>
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={handleSpreadsheetSelect}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {importError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                      {importError}
                    </div>
                  )}

                  {importedRows.length > 0 && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-3 py-2 bg-teal-50 border-b border-teal-100 flex items-center justify-between text-xs text-teal-900">
                        <span className="font-semibold">
                          تمت قراءة {importedRows.length} تلميذ من ملف{' '}
                          {importFormat}
                        </span>
                        <span className="text-[11px] text-teal-700">
                          معاينة قبل الحفظ
                        </span>
                      </div>
                      <div className="max-h-48 overflow-y-auto">
                        <table className="w-full text-right text-xs border-collapse">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                            <tr>
                              <th className="py-2 px-3">#</th>
                              <th className="py-2 px-3">الرمز</th>
                              <th className="py-2 px-3">الاسم الكامل</th>
                              <th className="py-2 px-3">ولي الأمر</th>
                              <th className="py-2 px-3">الهاتف</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {importedRows.slice(0, 100).map((row, index) => (
                              <tr key={`${row.fullName}-${index}`}>
                                <td className="py-1.5 px-3 text-slate-400 tabular-nums">
                                  {index + 1}
                                </td>
                                <td className="py-1.5 px-3 font-mono-num text-slate-600">
                                  {row.studentCode || 'تلقائي'}
                                </td>
                                <td className="py-1.5 px-3 font-medium text-slate-900">
                                  {row.fullName}
                                </td>
                                <td className="py-1.5 px-3 text-slate-600">
                                  {row.guardianName || '—'}
                                </td>
                                <td
                                  className="py-1.5 px-3 font-mono-num text-slate-600"
                                  dir="ltr"
                                >
                                  {row.guardianPhone || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {importedRows.length > 100 && (
                        <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500">
                          يتم عرض أول 100 تلميذ في المعاينة وسيتم استيراد كامل
                          القائمة ({importedRows.length}).
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStudentModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={
                    savingStudent ||
                    parsingFile ||
                    (studentMode === 'excel' && importedRows.length === 0)
                  }
                  className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingStudent
                    ? 'جاري الإضافة...'
                    : studentMode === 'excel' && importedRows.length > 0
                    ? `استيراد ${importedRows.length} تلميذ`
                    : 'إضافة للقسم'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
