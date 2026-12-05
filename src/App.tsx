import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ClipboardList,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Printer,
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
import { AbsenceReportModal } from './components/AbsenceReportModal.tsx';

type ActiveTab =
  | 'dashboard'
  | 'logs'
  | 'classes'
  | 'teachers'
  | 'supervisors';
type SupervisorTab = 'duty' | 'logs';

function BrandMark() {
  return (
    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-700 to-teal-800 text-white flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(15,118,110,0.28)]">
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
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [showGlobalPrintModal, setShowGlobalPrintModal] = useState(false);

  const [logsSearch, setLogsSearch] = useState('');
  const [logsClassId, setLogsClassId] = useState<number | null>(null);
  const [logsDate, setLogsDate] = useState('');
  const [createClassTrigger, setCreateClassTrigger] = useState(0);

  const accountMenuRef = useRef<HTMLDivElement | null>(null);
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
    if (!mobileNavOpen && !accountMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
        setAccountMenuOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [mobileNavOpen, accountMenuOpen]);

  const handleAuthenticated = (
    newToken: string,
    loggedInAccount: AccountProfile
  ) => {
    setAuthToken(newToken);
    setAccount(loggedInAccount);
    setActiveTab('dashboard');
    setSupervisorTab('duty');
    setMobileNavOpen(false);
    setAccountMenuOpen(false);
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
    setAccountMenuOpen(false);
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
    setAccountMenuOpen(false);
  };

  if (restoringSession) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-sm text-slate-600">
        <BrandMark />
        <span>جاري التحقق من الجلسة...</span>
      </div>
    );
  }

  if (!account) {
    return <AuthGate onAuthenticated={handleAuthenticated} />;
  }

  // Dedicated Supervisor Duty Workspace (Top Navigation Bar)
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
        title: 'سجل الغيابات والتقارير',
        subtitle:
          'مراجعة الغيابات المسجلة وطباعة كشوف الغيابات حسب القسم أو لكل الأقسام',
      },
    };

    return (
      <div className="min-h-screen flex flex-col">
        {/* Sleek 3-Zone Top Navigation Bar */}
        <header className="sticky top-0 z-40 bg-white/92 backdrop-blur-md border-b border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
            {/* Zone 1: Brand */}
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen((prev) => !prev)}
                className="md:hidden p-2 -mr-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl cursor-pointer"
                aria-label="فتح القائمة"
              >
                {mobileNavOpen ? (
                  <X className="w-5 h-5" />
                ) : (
                  <Menu className="w-5 h-5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSupervisorTab('duty');
                  setMobileNavOpen(false);
                }}
                className="flex items-center gap-2.5 cursor-pointer shrink-0"
              >
                <BrandMark />
                <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
                  حاضر
                </span>
              </button>
            </div>

            {/* Zone 2: Horizontal Main Nav */}
            <nav className="hidden md:flex items-center gap-2 h-full">
              {supervisorNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = supervisorTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSupervisorTab(item.id)}
                    className={`relative h-full px-3.5 flex items-center gap-2 text-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'text-teal-800 font-bold'
                        : 'text-slate-600 hover:text-slate-900 font-medium'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-teal-700' : 'text-slate-400'
                      }`}
                    />
                    <span>{item.label}</span>
                    {isActive && (
                      <span className="absolute inset-x-2 bottom-0 h-[2.5px] bg-teal-700 rounded-t-full" />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Primary Action & Account Menu */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowGlobalPrintModal(true)}
                className="h-9 px-3.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-[0_1px_2px_rgba(15,118,110,0.25)] active:scale-[0.98]"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة تقرير</span>
              </button>

              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-100/80 hover:bg-slate-200/70 rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <span className="w-5 h-5 rounded-lg bg-teal-700/15 text-teal-800 font-bold flex items-center justify-center text-[11px]">
                    {account.fullName.trim().charAt(0) || 'م'}
                  </span>
                  <span className="hidden sm:inline max-w-[120px] truncate">
                    {account.fullName}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {accountMenuOpen && (
                  <div className="absolute left-0 mt-2 w-60 bg-white border border-slate-200 rounded-2xl shadow-xl p-2 z-50 animate-modal-in">
                    <div className="px-3 py-2 border-b border-slate-100">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {account.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {account.subject || 'مشرف تربية · المداومة'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        loadAllData(account);
                        setAccountMenuOpen(false);
                      }}
                      className="w-full mt-1 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl flex items-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                      <span>تحديث البيانات</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-xl flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>تسجيل الخروج</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Mobile Slide-down Nav */}
          {mobileNavOpen && (
            <div className="md:hidden border-t border-slate-200/80 bg-white px-4 py-3 space-y-1 animate-panel-in">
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
                    className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm rounded-xl cursor-pointer ${
                      isActive
                        ? 'bg-teal-700 text-white font-semibold'
                        : 'text-slate-700 hover:bg-slate-100 font-medium'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 animate-panel-in">
          {/* Page Context Strip */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/75 pb-5">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                {supervisorPageMeta[supervisorTab].title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                {supervisorPageMeta[supervisorTab].subtitle}
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>{formatArabicDate(todayIso)}</span>
              </span>
              <button
                type="button"
                onClick={() => loadAllData(account)}
                disabled={loadingData}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`}
                />
                <span>تحديث</span>
              </button>
            </div>
          </div>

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

        <AbsenceReportModal
          isOpen={showGlobalPrintModal}
          onClose={() => setShowGlobalPrintModal(false)}
          classes={classes}
        />
      </div>
    );
  }

  // Dedicated Teacher Mobile & Timetable-Synced Roll-Call Workspace
  if (account.role !== 'admin') {
    return (
      <TeacherMobileView account={account} onSignOut={handleSignOut} />
    );
  }

  // Admin Account Experience (Modern Top Navigation Bar + Executive Workspace)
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
      label: 'مشرفو التربية',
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
      title: 'سجل الغيابات والتبريرات والتقارير',
      subtitle:
        'متابعة الغيابات وتوثيق الأعذار وطباعة التقارير حسب القسم أو لكل الأقسام',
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

  return (
    <div className="min-h-screen flex flex-col">
      {/* Sleek Top Primary Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/92 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Single-line Brand */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              className="lg:hidden p-2 -mr-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl cursor-pointer"
              aria-label="فتح القائمة الرئيسية"
            >
              {mobileNavOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('dashboard');
                setMobileNavOpen(false);
              }}
              className="flex items-center gap-2.5 cursor-pointer shrink-0"
            >
              <BrandMark />
              <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
                حاضر
              </span>
            </button>
          </div>

          {/* Zone 2: Horizontal Top Navigation Links */}
          <nav
            aria-label="القائمة الرئيسية"
            className="hidden lg:flex items-center gap-1 xl:gap-2 h-full"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative h-full px-3 xl:px-3.5 flex items-center gap-2 text-[13px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-teal-800 font-bold'
                      : 'text-slate-600 hover:text-slate-900 font-medium'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-teal-700' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`text-[11px] font-mono-num tabular-nums ${
                        item.countTone === 'alert'
                          ? 'text-rose-700 font-bold'
                          : isActive
                          ? 'text-teal-700 font-semibold'
                          : 'text-slate-400'
                      }`}
                    >
                      · {item.count}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute inset-x-2 bottom-0 h-[2.5px] bg-teal-700 rounded-t-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary CTA + Compact Account Menu */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleNewClassAction}
              className="h-9 px-3.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-[0_1px_2px_rgba(15,118,110,0.28)] active:scale-[0.98]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>قسم جديد</span>
            </button>

            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="h-9 px-2.5 sm:px-3 text-xs font-medium text-slate-700 bg-slate-100/80 hover:bg-slate-200/70 rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                aria-label="قائمة الحساب"
              >
                <span className="w-5 h-5 rounded-lg bg-teal-700/15 text-teal-800 font-bold flex items-center justify-center text-[11px]">
                  {account.fullName.trim().charAt(0) || 'إ'}
                </span>
                <span className="hidden sm:inline max-w-[110px] truncate">
                  {account.fullName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {accountMenuOpen && (
                <div className="absolute left-0 mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl p-2 z-50 animate-modal-in">
                  <div className="px-3 py-2.5 border-b border-slate-100">
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {account.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      إدارة المتوسطة · {classes.length} أقسام · {teachers.length}{' '}
                      أساتذة
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowGlobalPrintModal(true);
                      setAccountMenuOpen(false);
                    }}
                    className="w-full mt-1 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl flex items-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-teal-700" />
                    <span>طباعة تقارير الغيابات</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      loadAllData(account);
                      setAccountMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-xl flex items-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                    <span>تحديث البيانات</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-xl flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>تسجيل الخروج</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile / Tablet Slide-Down Nav Menu */}
        {mobileNavOpen && (
          <div className="lg:hidden border-t border-slate-200/80 bg-white px-4 py-3 space-y-1 animate-panel-in">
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
                  className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-sm rounded-xl transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-teal-700 text-white font-semibold'
                      : 'text-slate-700 hover:bg-slate-100 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`text-xs font-mono-num tabular-nums ${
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
          </div>
        )}
      </header>

      {/* Main Workspace Canvas */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 animate-panel-in">
        {/* Contextual Workspace Title Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/75 pb-5">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              {pageMeta[activeTab].title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {pageMeta[activeTab].subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{formatArabicDate(todayIso)}</span>
            </span>
            <button
              type="button"
              onClick={() => setShowGlobalPrintModal(true)}
              className="h-9 px-3.5 text-xs font-semibold text-teal-800 bg-teal-50/80 hover:bg-teal-100/80 border border-teal-200/80 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة تقرير الغيابات</span>
            </button>
            <button
              type="button"
              onClick={() => loadAllData(account)}
              disabled={loadingData}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-[0.98]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`}
              />
              <span>تحديث</span>
            </button>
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
            onOpenPrintReports={() => setShowGlobalPrintModal(true)}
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

      <AbsenceReportModal
        isOpen={showGlobalPrintModal}
        onClose={() => setShowGlobalPrintModal(false)}
        classes={classes}
      />
    </div>
  );
}
