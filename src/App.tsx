import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, formatArabicDate, setAuthToken } from './lib/api.ts';
import type {
  AccountProfile,
  AnalyticsSummary,
  ClassItem,
  StaffTeacherOption,
  SupervisorAccountItem,
  TeacherAccountItem,
} from './types.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { AbsenceLogsView } from './components/AbsenceLogsView.tsx';
import { ClassesView } from './components/ClassesView.tsx';
import { TeachersView } from './components/TeachersView.tsx';
import { SupervisorDutyView } from './components/SupervisorDutyView.tsx';
import { TeacherMobileView } from './components/TeacherMobileView.tsx';

type ActiveTab =
  | 'dashboard'
  | 'logs'
  | 'classes'
  | 'teachers'
  | 'supervisors';
type SupervisorTab = 'duty' | 'logs';

function BrandMark() {
  return (
    <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0 shadow-[0_2px_6px_rgba(15,118,110,0.28)]">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9 11l3 3L22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    </div>
  );
}

export default function App() {
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherAccountItem[]>([]);
  const [staffTeachers, setStaffTeachers] = useState<StaffTeacherOption[]>([]);
  const [supervisors, setSupervisors] = useState<SupervisorAccountItem[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [updatingThreshold, setUpdatingThreshold] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [supervisorTab, setSupervisorTab] = useState<SupervisorTab>('duty');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [logsSearch, setLogsSearch] = useState('');
  const [logsClassId, setLogsClassId] = useState<number | null>(null);
  const [logsDate, setLogsDate] = useState('');
  const [createClassTrigger, setCreateClassTrigger] = useState(0);

  const todayIso = new Date().toISOString().slice(0, 10);

  const loadAllData = useCallback(async (currentAccount: AccountProfile) => {
    if (
      currentAccount.role !== 'admin' &&
      currentAccount.role !== 'supervisor'
    ) {
      return;
    }
    setLoadingData(true);
    setDataError(null);
    try {
      if (currentAccount.role === 'admin') {
        const today = new Date().toISOString().slice(0, 10);
        const [classesRes, teachersRes, supervisorsRes, analyticsRes] =
          await Promise.all([
            apiRequest<{ classes: ClassItem[] }>('/api/classes'),
            apiRequest<{ teachers: TeacherAccountItem[] }>('/api/teachers'),
            apiRequest<{ supervisors: SupervisorAccountItem[] }>(
              '/api/supervisors'
            ),
            apiRequest<AnalyticsSummary>(`/api/analytics?date=${today}`),
          ]);
        setClasses(classesRes.classes);
        setTeachers(teachersRes.teachers);
        setStaffTeachers(
          teachersRes.teachers.map((t) => ({
            id: t.id,
            fullName: t.fullName,
            subject: t.subject,
          }))
        );
        setSupervisors(supervisorsRes.supervisors);
        setAnalytics(analyticsRes);
      } else {
        const [classesRes, staffTeachersRes] = await Promise.all([
          apiRequest<{ classes: ClassItem[] }>('/api/classes'),
          apiRequest<{ teachers: StaffTeacherOption[] }>(
            '/api/staff/teachers'
          ),
        ]);
        setClasses(classesRes.classes);
        setStaffTeachers(staffTeachersRes.teachers);
      }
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

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  const handleAuthenticated = (
    newToken: string,
    loggedInAccount: AccountProfile
  ) => {
    setAuthToken(newToken);
    setAccount(loggedInAccount);
    setActiveTab('dashboard');
    setSupervisorTab('duty');
    setMobileNavOpen(false);
  };

  const handleSignOut = () => {
    apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthToken(null);
    setAccount(null);
    setClasses([]);
    setTeachers([]);
    setStaffTeachers([]);
    setSupervisors([]);
    setAnalytics(null);
    setLogsSearch('');
    setLogsClassId(null);
    setLogsDate('');
    setMobileNavOpen(false);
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
    setMobileNavOpen(false);
  };

  if (restoringSession) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex flex-col items-center justify-center gap-3 text-sm text-slate-600">
        <BrandMark />
        <span>جاري التحقق من الجلسة...</span>
      </div>
    );
  }

  if (!account) {
    return <AuthGate onAuthenticated={handleAuthenticated} />;
  }

  // Dedicated Supervisor Duty Workspace (Sidebar + Contextual Topbar)
  if (account.role === 'supervisor') {
    const supervisorNavItems: Array<{
      id: SupervisorTab;
      label: string;
      icon: typeof ShieldCheck;
    }> = [
      { id: 'duty', label: 'تسجيل المداومة', icon: ShieldCheck },
      { id: 'logs', label: 'سجل الغيابات', icon: ClipboardList },
    ];

    const supervisorPageMeta: Record<
      SupervisorTab,
      { title: string; subtitle: string }
    > = {
      duty: {
        title: 'بوابة مشرف التربية — قسم المداومة',
        subtitle:
          'اختيار أي قسم في المتوسطة وتدوين اسم الأستاذ الغائب وتسجيل حضور وغياب التلاميذ',
      },
      logs: {
        title: 'سجل الغيابات والتبريرات',
        subtitle: 'مراجعة الغيابات المسجلة وحالات التبرير الصادرة من لوحة التحكم',
      },
    };

    const renderSupervisorSidebarContent = () => (
      <div className="flex flex-col h-full">
        <div className="px-5 h-16 border-b border-slate-200/80 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setSupervisorTab('duty');
              setMobileNavOpen(false);
            }}
            className="flex items-center gap-2.5 text-right cursor-pointer"
          >
            <BrandMark />
            <div>
              <div className="font-display text-base font-bold text-slate-900 leading-none">
                حاضر
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                مشرف التربية · المداومة
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
            aria-label="إغلاق القائمة"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3.5 space-y-1">
          <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400">
            مساحة العمل
          </div>
          {supervisorNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = supervisorTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSupervisorTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm rounded-xl transition-all duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-teal-700 text-white font-semibold shadow-[0_2px_8px_rgba(15,118,110,0.2)]'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-slate-200/80 space-y-2.5">
          <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {account.fullName}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {account.subject || 'مشرف تربية'}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </div>
    );

    return (
      <div className="min-h-screen bg-[#F4F6F9] flex">
        <aside className="hidden lg:block w-[264px] shrink-0 bg-white border-l border-slate-200/80 sticky top-0 h-screen">
          {renderSupervisorSidebarContent()}
        </aside>

        {mobileNavOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex animate-backdrop-in">
            <div
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative z-10 w-[272px] max-w-[85vw] bg-white h-full border-l border-slate-200 shadow-xl">
              {renderSupervisorSidebarContent()}
            </aside>
          </div>
        )}

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl cursor-pointer shrink-0"
                aria-label="فتح القائمة"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                  {supervisorPageMeta[supervisorTab].title}
                </h1>
                <p className="hidden sm:block text-xs text-slate-500 truncate">
                  {supervisorPageMeta[supervisorTab].subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span className="hidden md:inline text-xs text-slate-500 tabular-nums">
                {formatArabicDate(todayIso)}
              </span>
              <button
                type="button"
                onClick={() => loadAllData(account)}
                disabled={loadingData}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-[0.98]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">تحديث</span>
              </button>
            </div>
          </header>

          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 animate-panel-in">
            {dataError && (
              <div className="bg-white border border-rose-200 rounded-2xl p-4 text-rose-800 text-sm">
                {dataError}
              </div>
            )}

            {supervisorTab === 'duty' && (
              <SupervisorDutyView
                account={account}
                classes={classes}
                teachers={staffTeachers}
                onDataUpdated={() => loadAllData(account)}
              />
            )}

            {supervisorTab === 'logs' && (
              <AbsenceLogsView
                classes={classes}
                initialSearch={logsSearch}
                initialClassId={logsClassId}
                initialDate={logsDate}
                canJustify={false}
                onDataUpdated={() => loadAllData(account)}
              />
            )}
          </main>
        </div>
      </div>
    );
  }

  // Dedicated Teacher Mobile & Timetable-Synced Roll-Call Workspace
  if (account.role !== 'admin') {
    return (
      <TeacherMobileView account={account} onSignOut={handleSignOut} />
    );
  }

  // Admin Account Experience (RTL Sidebar + Contextual Top Header Workspace)
  const activeAlertsCount = analytics?.escalationSummary?.activeAlertsCount ?? 0;
  const pendingJustificationsCount =
    analytics?.pendingJustifications?.length ?? 0;

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
    countTone?: 'alert' | 'neutral';
  }> = [
    {
      id: 'dashboard',
      label: 'لوحة المتابعة',
      icon: LayoutDashboard,
      count: activeAlertsCount > 0 ? activeAlertsCount : undefined,
      countTone: activeAlertsCount > 0 ? 'alert' : 'neutral',
    },
    {
      id: 'logs',
      label: 'سجل الغيابات',
      icon: ClipboardList,
      count:
        pendingJustificationsCount > 0 ? pendingJustificationsCount : undefined,
      countTone: 'neutral',
    },
    {
      id: 'classes',
      label: 'الأقسام والتلاميذ',
      icon: Users,
      count: classes.length > 0 ? classes.length : undefined,
      countTone: 'neutral',
    },
    {
      id: 'teachers',
      label: 'الأساتذة والتوقيت',
      icon: KeyRound,
      count: teachers.length > 0 ? teachers.length : undefined,
      countTone: 'neutral',
    },
    {
      id: 'supervisors',
      label: 'مشرفو التربية والمداومة',
      icon: ShieldCheck,
      count: supervisors.length > 0 ? supervisors.length : undefined,
      countTone: 'neutral',
    },
  ];

  const pageMeta: Record<ActiveTab, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'لوحة المتابعة اليومية',
      subtitle: 'إحصائيات الحضور والوارد المباشر من تطبيق الأساتذة والمداومات',
    },
    logs: {
      title: 'سجل الغيابات والتبريرات',
      subtitle: 'متابعة الغيابات وتوثيق الأعذار وتصدير التقارير',
    },
    classes: {
      title: 'الأقسام والتلاميذ',
      subtitle: 'إدارة أقسام المتوسطة وقوائم التلاميذ واستيراد Excel / CSV',
    },
    teachers: {
      title: 'الأساتذة والتوقيت الأسبوعي',
      subtitle:
        'حسابات الأساتذة وإسناد الأقسام والتوقيت الأسبوعي وتعويض الحصص',
    },
    supervisors: {
      title: 'مشرف التربية وقسم المداومة',
      subtitle:
        'إدارة حسابات مشرفي التربية واستقبال حصص المداومة عند غياب الأستاذ',
    },
  };

  const renderAdminSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 border-b border-slate-200/80 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            setActiveTab('dashboard');
            setMobileNavOpen(false);
          }}
          className="flex items-center gap-2.5 text-right cursor-pointer"
        >
          <BrandMark />
          <div>
            <div className="font-display text-base font-bold text-slate-900 leading-none">
              حاضر
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              إدارة المتوسطة
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
          aria-label="إغلاق القائمة"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3.5 space-y-1 overflow-y-auto">
        <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400">
          القائمة الرئيسية
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-sm rounded-xl transition-all duration-150 cursor-pointer ${
                isActive
                  ? 'bg-teal-700 text-white font-semibold shadow-[0_2px_8px_rgba(15,118,110,0.22)]'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span
                  className={`text-xs font-mono-num tabular-nums shrink-0 ${
                    isActive
                      ? 'text-teal-50'
                      : item.countTone === 'alert'
                      ? 'text-rose-700 font-bold'
                      : 'text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-slate-200/70 px-1">
          <button
            type="button"
            onClick={handleNewClassAction}
            className="w-full px-3.5 py-2.5 text-xs font-semibold text-teal-800 bg-teal-50/80 hover:bg-teal-100/80 border border-teal-200/70 rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.985]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة قسم جديد</span>
          </button>
        </div>
      </nav>

      <div className="p-3.5 border-t border-slate-200/80 space-y-2.5">
        <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
          <div className="text-xs font-semibold text-slate-900 truncate">
            {account.fullName}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {classes.length} أقسام · {teachers.length} أساتذة
          </div>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex">
      {/* Desktop Right Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 bg-white border-l border-slate-200/80 sticky top-0 h-screen">
        {renderAdminSidebarContent()}
      </aside>

      {/* Mobile / Tablet Slide-over Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex animate-backdrop-in">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-[276px] max-w-[85vw] bg-white h-full border-l border-slate-200 shadow-xl">
            {renderAdminSidebarContent()}
          </aside>
        </div>
      )}

      {/* Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Header */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl cursor-pointer shrink-0"
              aria-label="فتح القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {pageMeta[activeTab].title}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 truncate">
                {pageMeta[activeTab].subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 tabular-nums">
              {formatArabicDate(todayIso)}
            </span>
            <button
              type="button"
              onClick={() => loadAllData(account)}
              disabled={loadingData}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-[0.98]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">تحديث</span>
            </button>
            <button
              type="button"
              onClick={handleNewClassAction}
              className="h-9 px-3.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-[0_1px_2px_rgba(15,118,110,0.25)] active:scale-[0.98]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>قسم جديد</span>
            </button>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 animate-panel-in">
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
              onDataUpdated={() => loadAllData(account)}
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
              classes={classes}
              onRefreshTeachers={() => loadAllData(account)}
            />
          )}

          {activeTab === 'supervisors' && (
            <SupervisorDutyView
              account={account}
              classes={classes}
              teachers={staffTeachers}
              supervisors={supervisors}
              onDataUpdated={() => loadAllData(account)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
