import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  User,
} from 'lucide-react';
import type { AccountProfile } from '../types.ts';
import { apiRequest } from '../lib/api.ts';

interface AuthGateProps {
  onAuthenticated: (token: string, account: AccountProfile) => void;
}

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [hasEnvPasscode, setHasEnvPasscode] = useState(false);

  // Login / Setup form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ hasAdmin: boolean; hasEnvPasscode: boolean }>(
      '/api/auth/status'
    )
      .then((data) => {
        if (!active) return;
        setHasAdmin(Boolean(data.hasAdmin));
        setHasEnvPasscode(Boolean(data.hasEnvPasscode));
      })
      .catch(() => {
        if (!active) return;
        setError('تعذر الاتصال بالخادم، يرجى تحديث الصفحة.');
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const isFirstRunSetup = !checkingStatus && !hasAdmin && !hasEnvPasscode;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ token: string; account: AccountProfile }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        }
      );
      onAuthenticated(res.token, res.account);
    } catch (err: any) {
      setError(err.message || 'اسم المستخدم أو كلمة المرور غير صحيحة.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ token: string; account: AccountProfile }>(
        '/api/auth/setup-admin',
        {
          method: 'POST',
          body: JSON.stringify({ username, fullName, password }),
        }
      );
      onAuthenticated(res.token, res.account);
    } catch (err: any) {
      setError(err.message || 'تعذر إعداد حساب الإدارة.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] bg-architectural-grid flex flex-col justify-between">
      {/* Crisp 3-Zone Top Bar */}
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-teal-700 text-white flex items-center justify-center shadow-[0_2px_6px_rgba(15,118,110,0.28)]">
              <svg
                width="16"
                height="16"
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
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              حاضر
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-slate-600">
            <span className="whitespace-nowrap shrink-0">لوحة الإدارة</span>
            <span className="whitespace-nowrap shrink-0">تطبيق الأساتذة</span>
            <span className="whitespace-nowrap shrink-0">المداومة والتعويض</span>
            <span className="whitespace-nowrap shrink-0">الإشعارات الرسمية</span>
          </nav>

          <a
            href="#auth-card"
            className="h-9 px-3.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>دخول البوابة</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </a>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 py-10 lg:py-16 w-full grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Right Editorial Overview */}
          <div className="lg:col-span-6 space-y-7 animate-panel-in">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-teal-700 tracking-wide">
                نظام إدارة مواظبة التلاميذ · التعليم المتوسط
              </p>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold text-slate-900 leading-[1.2]">
                ضبط الحضور والغيابات اليومية بدقة وانسيابية في متوسطة واحدة.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                بيئة موحدة للإدارة ومشرفي التربية والأساتذة؛ تُدار الأقسام
                والتوقيت الأسبوعي مركزياً، ويُسجّل الأستاذ غيابات حصته من
                هاتفه تلقائياً وفق ساعته المحلية.
              </p>
            </div>

            <div className="border-t border-slate-200/80 pt-6 space-y-5">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 text-teal-700 flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <CalendarClock className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    توقيت أسبوعي متزامن مع ساعة الهاتف
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    تُحدد الحصة والقسم والحجرة آلياً لحظة فتح تطبيق الأستاذ، مع
                    إمكانية تعويض الحصص عند غياب زميل أو استغلال ساعات الفراغ.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 text-teal-700 flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <ShieldAlert className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    السلم القانوني للغيابات وطباعة الإشعارات
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    رصد تلقائي لمراحل الإشعار الأول (3 أيام)، الإشعار الثاني،
                    الإعذار، ومقرر الشطب مع نموذج طباعة رسمي جاهز.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 text-teal-700 flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <ClipboardCheck className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    تبرير مركزي وربط فوري مع قسم المداومة
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    تعالج الإدارة التبريرات من لوحة التحكم فتنعكس فوراً لدى
                    الأستاذ ومشرف التربية دون إدخال مزدوج.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Left Authentication Card */}
          <div className="lg:col-span-6" id="auth-card">
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 max-w-md mx-auto w-full shadow-[0_10px_30px_rgba(15,23,42,0.05)] animate-modal-in">
              {checkingStatus ? (
                <div className="py-12 space-y-3 text-center">
                  <div className="w-8 h-8 rounded-full border-2 border-teal-700/20 border-t-teal-700 animate-spin mx-auto" />
                  <p className="text-xs text-slate-500">
                    جاري التحقق من إعداد النظام...
                  </p>
                </div>
              ) : isFirstRunSetup ? (
                <form onSubmit={handleBootstrapAdmin} className="space-y-4">
                  <div className="border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-2 text-teal-700 text-xs font-semibold mb-1.5">
                      <KeyRound className="w-4 h-4" />
                      <span>الإعداد الأول للمتوسطة</span>
                    </div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      إنشاء حساب الإدارة الموحد
                    </h2>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      عيّن اسم المستخدم وكلمة المرور لحساب إدارة المتوسطة، وبعدها
                      يمكنك إنشاء حسابات الأساتذة ومشرفي التربية.
                    </p>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs"
                    >
                      {error}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      اسم المتوسطة / الإدارة
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="مثال: متوسطة بن لحرش عمار"
                      className="w-full h-11 px-3.5 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      اسم مستخدم الإدارة (بالإنجليزية)
                    </label>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="admin"
                      className="w-full h-11 px-3.5 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 text-left transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      كلمة المرور (6 أحرف على الأقل)
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        dir="ltr"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full h-11 pr-3.5 pl-10 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 text-left transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={
                          showPassword
                            ? 'إخفاء كلمة المرور'
                            : 'إظهار كلمة المرور'
                        }
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-all cursor-pointer disabled:opacity-60 shadow-[0_2px_6px_rgba(15,118,110,0.22)] active:scale-[0.99]"
                  >
                    {submitting
                      ? 'جاري تهيئة الحساب...'
                      : 'حفظ حساب الإدارة والدخول'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="border-b border-slate-100 pb-4">
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      تسجيل الدخول إلى المنصة
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      أدخل بيانات الحساب الخاص بالإدارة، مشرف التربية، أو
                      الأستاذ.
                    </p>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs"
                    >
                      {error}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      اسم المستخدم
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        dir="ltr"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="admin / supervisor / teacher"
                        className="w-full h-11 pr-10 pl-3.5 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 text-left transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      كلمة المرور
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        dir="ltr"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full h-11 pr-10 pl-10 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 text-left transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={
                          showPassword
                            ? 'إخفاء كلمة المرور'
                            : 'إظهار كلمة المرور'
                        }
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-all cursor-pointer disabled:opacity-60 shadow-[0_2px_6px_rgba(15,118,110,0.22)] active:scale-[0.99]"
                  >
                    {submitting ? 'جاري التحقق...' : 'دخول إلى المنصة'}
                  </button>

                  <div className="pt-2 flex items-center gap-2 text-xs text-slate-500">
                    <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                    <span>
                      دخول موحد وآمن لإدارة المتوسطة، مشرفي التربية، والأساتذة
                    </span>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200/80 bg-white">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>منصة حاضر لإدارة مواظبة التلاميذ في التعليم المتوسط</span>
          <span>متابعة مركزية · تطبيق ميداني متزامن</span>
        </div>
      </footer>
    </div>
  );
}
