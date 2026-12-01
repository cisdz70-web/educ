import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Smartphone,
  Users,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './lib/api.ts';
import type {
  AccountProfile,
  AnalyticsSummary,
  ClassItem,
  TeacherAccountItem,
} from './types.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { AbsenceLogsView } from './components/AbsenceLogsView.tsx';
import { ClassesView } from './components/ClassesView.tsx';
import { TeachersView } from './components/TeachersView.tsx';

type ActiveTab = 'dashboard' | 'logs' | 'classes' | 'teachers';

export default function App() {
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherAccountItem[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [updatingThreshold, setUpdatingThreshold] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [logsSearch, setLogsSearch] = useState('');
  const [logsClassId, setLogsClassId] = useState<number | null>(null);
  const [logsDate, setLogsDate] = useState('');
  const [createClassTrigger, setCreateClassTrigger] = useState(0);

  const loadAllData = useCallback(async (currentAccount: AccountProfile) => {
    if (currentAccount.role !== 'admin') return;
    setLoadingData(true);
    setDataError(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const [classesRes, teachersRes, analyticsRes] = await Promise.all([
        apiRequest<{ classes: ClassItem[] }>('/api/classes'),
        apiRequest<{ teachers: TeacherAccountItem[] }>('/api/teachers'),
        apiRequest<AnalyticsSummary>(`/api/analytics?date=${today}`),
      ]);
      setClasses(classesRes.classes);
      setTeachers(teachersRes.teachers);
      setAnalytics(analyticsRes);
    } catch (err: any) {
      setDataError(err.message || 'تعذر الاتصال بالخادم.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<{ account: AccountProfile }>('/api/me')
      .then((res) => {
        if (active && res.account) {
          setAccount(res.account);
        }
      })
      .catch(() => {
        // No active cookie session
      })
      .finally(() => {
        if (active) setRestoringSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (account) {
      loadAllData(account);
    }
  }, [account, loadAllData]);

  const handleAuthenticated = (
    newToken: string,
    loggedInAccount: AccountProfile
  ) => {
    setAuthToken(newToken);
    setAccount(loggedInAccount);
    setActiveTab('dashboard');
  };

  const handleSignOut = () => {
    apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthToken(null);
    setAccount(null);
    setClasses([]);
    setTeachers([]);
    setAnalytics(null);
    setLogsSearch('');
    setLogsClassId(null);
    setLogsDate('');
  };

  const handleSeedSample = async () => {
    if (!account) return;
    setSeeding(true);
    setDataError(null);
    try {
      await apiRequest('/api/seed-sample', { method: 'POST' });
      await loadAllData(account);
    } catch (err: any) {
      setDataError(err.message || 'تعذر تعبئة البيانات النموذجية.');
    } finally {
      setSeeding(false);
    }
  };

  const handleUpdateThreshold = async (nextThreshold: number) => {
    if (!account) return;
    setUpdatingThreshold(true);
    setDataError(null);
    try {
      await apiRequest('/api/settings/alert-threshold', {
        method: 'PATCH',
        body: JSON.stringify({ threshold: nextThreshold }),
      });
      await loadAllData(account);
    } catch (err: any) {
      setDataError(err.message || 'تعذر تحديث عتبة التنبيه.');
    } finally {
      setUpdatingThreshold(false);
    }
  };

  const handleOpenLogsForSession = (classId: number, date: string) => {
    setLogsSearch('');
    setLogsClassId(classId);
    setLogsDate(date);
    setActiveTab('logs');
  };

  const handleOpenStudentLogs = (studentName: string) => {
    setLogsClassId(null);
    setLogsDate('');
    setLogsSearch(studentName);
    setActiveTab('logs');
  };

  const handleNewClassAction = () => {
    setActiveTab('classes');
    setCreateClassTrigger((n) => n + 1);
  };

  if (restoringSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        جاري التحقق من الجلسة...
      </div>
    );
  }

  if (!account) {
    return <AuthGate onAuthenticated={handleAuthenticated} />;
  }

  // If a teacher account logs into the Admin website, guide them directly to the independent Teacher Mobile App
  if (account.role !== 'admin') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
            <Smartphone className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-xl font-bold text-slate-900">
              مرحباً، {account.fullName}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              هذا الموقع مخصص لإدارة المتوسطة فقط. لتسجيل غيابات التلاميذ، يرجى
              تسجيل الدخول عبر تطبيق الأساتذة المستقل المرتبط بهذه المنصة.
            </p>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Admin Account Experience
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'dashboard', label: 'لوحة المتابعة', icon: LayoutDashboard },
    { id: 'logs', label: 'سجل الغيابات', icon: ClipboardList },
    { id: 'classes', label: 'الأقسام والتلاميذ', icon: Users },
    { id: 'teachers', label: 'حسابات الأساتذة', icon: KeyRound },
  ];

  const pageMeta: Record<ActiveTab, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'لوحة المتابعة اليومية',
      subtitle: 'إحصائيات الحضور والوارد المباشر من تطبيق الأساتذة المستقل',
    },
    logs: {
      title: 'سجل الغيابات والتبريرات',
      subtitle: 'متابعة الغيابات وتوثيق الأعذار وتصدير التقارير',
    },
    classes: {
      title: 'الأقسام والتلاميذ',
      subtitle: 'إدارة القوائم وإسناد الأقسام إلى حسابات الأساتذة',
    },
    teachers: {
      title: 'حسابات الأساتذة وتطبيقهم المستقل',
      subtitle: 'إنشاء حسابات الأساتذة ومشاركة رابط تطبيق الهاتف المستقل',
    },
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* 3-Zone Top Navigation Contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            حاضر
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-teal-700 border-teal-700 font-semibold'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleNewClassAction}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>قسم جديد</span>
            </button>
          </div>
        </div>

        {/* Mobile Section Tabs */}
        <div className="md:hidden border-t border-slate-100 px-3 py-1.5 flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-2 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-teal-50 text-teal-800 font-semibold'
                    : 'text-slate-600'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              {pageMeta[activeTab].title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              {pageMeta[activeTab].subtitle}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => loadAllData(account)}
              disabled={loadingData}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`}
              />
              <span>تحديث</span>
            </button>

            <div className="flex items-center gap-2 text-xs text-slate-600 border-r border-slate-200 pr-3">
              <span className="truncate max-w-[160px] font-medium">
                {account.fullName}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-2.5 py-1.5 text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer flex items-center gap-1 whitespace-nowrap"
                title="تبديل الحساب / تسجيل الخروج"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">خروج</span>
              </button>
            </div>
          </div>
        </div>

        {activeTab === 'dashboard' && (
          <DashboardView
            analytics={analytics}
            loading={loadingData}
            error={dataError}
            seeding={seeding}
            updatingThreshold={updatingThreshold}
            onSeedSample={handleSeedSample}
            onUpdateThreshold={handleUpdateThreshold}
            onNavigateClasses={() => setActiveTab('classes')}
            onOpenLogsForSession={handleOpenLogsForSession}
            onOpenStudentLogs={handleOpenStudentLogs}
          />
        )}

        {activeTab === 'logs' && (
          <AbsenceLogsView
            classes={classes}
            initialSearch={logsSearch}
            initialClassId={logsClassId}
            initialDate={logsDate}
            onDataUpdated={() => loadAllData(account)}
          />
        )}

        {activeTab === 'classes' && (
          <ClassesView
            classes={classes}
            teachers={teachers}
            onRefreshClasses={() => loadAllData(account)}
            onNavigateTeachers={() => setActiveTab('teachers')}
            openCreateModalTrigger={createClassTrigger}
          />
        )}

        {activeTab === 'teachers' && (
          <TeachersView
            teachers={teachers}
            onRefreshTeachers={() => loadAllData(account)}
          />
        )}
      </main>
    </div>
  );
}
