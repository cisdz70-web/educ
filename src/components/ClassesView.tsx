import { useEffect, useState } from 'react';
import {
  Edit3,
  Plus,
  Smartphone,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ClassItem, StudentItem, TeacherAccountItem } from '../types.ts';
import {
  apiRequest,
  MIDDLE_SCHOOL_GRADES,
  MIDDLE_SCHOOL_SUBJECTS,
} from '../lib/api.ts';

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
  const [clsSubject, setClsSubject] = useState('');
  const [clsRoom, setClsRoom] = useState('');
  const [clsTeacherAccountId, setClsTeacherAccountId] = useState<string>('');
  const [savingClass, setSavingClass] = useState(false);

  // Add student modal
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [studentMode, setStudentMode] = useState<'single' | 'bulk'>('single');
  const [stName, setStName] = useState('');
  const [stCode, setStCode] = useState('');
  const [stGuardian, setStGuardian] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [bulkNames, setBulkNames] = useState('');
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
    setClsSubject(MIDDLE_SCHOOL_SUBJECTS[0]);
    setClsRoom('');
    setClsTeacherAccountId(teachers[0]?.id ? String(teachers[0].id) : '');
    setShowClassModal(true);
  };

  const openEditClassModal = (cls: ClassItem) => {
    setEditingClass(cls);
    setClsName(cls.name);
    setClsGrade(cls.gradeLevel);
    setClsSubject(cls.subject);
    setClsRoom(cls.room);
    setClsTeacherAccountId(
      cls.teacherAccountId ? String(cls.teacherAccountId) : ''
    );
    setShowClassModal(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingClass(true);
    setError(null);
    try {
      const teacherAccountId = clsTeacherAccountId
        ? Number(clsTeacherAccountId)
        : null;
      if (editingClass) {
        await apiRequest(`/api/classes/${editingClass.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: clsName,
            gradeLevel: clsGrade,
            subject: clsSubject,
            room: clsRoom,
            teacherAccountId,
          }),
        });
      } else {
        const res = await apiRequest<{ classItem: ClassItem }>('/api/classes', {
          method: 'POST',
          body: JSON.stringify({
            name: clsName,
            gradeLevel: clsGrade,
            subject: clsSubject,
            room: clsRoom,
            teacherAccountId,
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

  const handleAddStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) return;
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
          : {
              students: bulkNames
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean)
                .map((name) => ({ fullName: name })),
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
      {/* Teacher Account Assignment Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              إسناد الأقسام إلى حسابات الأساتذة
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              اختر حساب الأستاذ لكل قسم لكي يظهر له تلقائياً في تطبيق الأساتذة
              المرتبط بمجرد تسجيل دخوله.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onNavigateTeachers}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            إدارة حسابات الأساتذة ({teachers.length})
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
                          <span>{cls.subject}</span>
                          <span aria-hidden="true">·</span>
                          <span>{cls.room || cls.gradeLevel}</span>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-slate-600 tabular-nums shrink-0">
                        {cls.studentCount} تلميذ
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                      <UserCheck className="w-3 h-3 shrink-0 text-teal-700" />
                      <span className="truncate">
                        {cls.teacherAccountId
                          ? `مسند إلى: ${cls.teacherName}`
                          : 'غير مسند لحساب أستاذ بعد'}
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
                    <span aria-hidden="true">·</span>
                    <span>{selectedClass.subject}</span>
                    {selectedClass.teacherName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>الأستاذ: {selectedClass.teacherName}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowStudentModal(true)}
                    className="px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>إضافة تلاميذ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditClassModal(selectedClass)}
                    className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                    title="تعديل القسم وإسناد الأستاذ"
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
                      <th className="py-2.5 px-4 text-left">حذف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {loadingStudents ? (
                      [1, 2, 3, 4].map((i) => (
                        <tr key={i}>
                          <td colSpan={7} className="py-3 px-4">
                            <div className="h-5 bg-slate-100 rounded animate-pulse" />
                          </td>
                        </tr>
                      ))
                    ) : students.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-sm text-slate-500"
                        >
                          <div className="flex flex-col items-center gap-2">
                            <Users className="w-6 h-6 text-slate-300" />
                            <span>لا يوجد تلاميذ في هذا القسم بعد.</span>
                            <button
                              type="button"
                              onClick={() => setShowStudentModal(true)}
                              className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                            >
                              إضافة قائمة التلاميذ الآن
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      students.map((st) => (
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
                      ))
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
                {editingClass ? 'تعديل القسم وإسناد الأستاذ' : 'إضافة قسم دراسي جديد'}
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

              <div className="grid grid-cols-2 gap-3">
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
                    المادة
                  </label>
                  <select
                    required
                    value={clsSubject}
                    onChange={(e) => setClsSubject(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  >
                    {clsSubject &&
                      !MIDDLE_SCHOOL_SUBJECTS.includes(clsSubject) && (
                        <option value={clsSubject}>{clsSubject}</option>
                      )}
                    {MIDDLE_SCHOOL_SUBJECTS.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  القاعة
                </label>
                <input
                  type="text"
                  value={clsRoom}
                  onChange={(e) => setClsRoom(e.target.value)}
                  placeholder="القاعة 104"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    إسناد إلى حساب الأستاذ
                  </label>
                  {teachers.length === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowClassModal(false);
                        onNavigateTeachers();
                      }}
                      className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                    >
                      + إنشاء حساب أستاذ أولاً
                    </button>
                  )}
                </div>
                <select
                  value={clsTeacherAccountId}
                  onChange={(e) => setClsTeacherAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                >
                  <option value="">بدون إسناد حالياً</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      {t.fullName} ({t.username}
                      {t.subject ? ` · ${t.subject}` : ''})
                    </option>
                  ))}
                </select>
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

      {/* Add Students Modal (Single or Bulk) */}
      {showStudentModal && selectedClass && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5">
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

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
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
              ) : (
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
                  disabled={savingStudent}
                  className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingStudent ? 'جاري الإضافة...' : 'إضافة للقسم'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
