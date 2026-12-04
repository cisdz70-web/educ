import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  KeyRound,
  Lock,
  Smartphone,
  User,
  Users,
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

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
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
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            حاضر
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <span className="whitespace-nowrap shrink-0">لوحة المتابعة</span>
            <span className="whitespace-nowrap shrink-0">سجل الغيابات</span>
            <span className="whitespace-nowrap shrink-0">الأقسام والتلاميذ</span>
            <span className="whitespace-nowrap shrink-0">مشرف التربية والمداومة</span>
          </nav>
          <span className="text-xs font-medium text-teal-700 whitespace-nowrap shrink-0">
            بوابة المتوسطة
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-6xl mx-auto px-6 py-10 lg:py-16 w-full grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-sm font-medium text-teal-700">
              منصة خاصة بالتعليم المتوسط · حساب إدارة موحد وحسابات للأساتذة
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-900 leading-tight">
              متابعة غيابات تلاميذ المتوسطة بحسابات داخلية مباشرة.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              تدخل إدارة المتوسطة عبر حسابها الموحد لإنشاء أقسام السنوات الأربع
              وحسابات الأساتذة، ويسجل كل أستاذ دخوله لتدوين غيابات حصصه من
              هاتفه أو حاسوبه مباشرة.
            </p>

            <div className="space-y-4 pt-2">
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    حسابات الأساتذة داخل الموقع
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    بدون بريد إلكتروني؛ تنشئ إدارة المتوسطة اسم مستخدم وكلمة
                    مرور لكل أستاذ وتسند إليه أقسامه.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    ربط مباشر مع تطبيق الأساتذة المستقل
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    يتصل تطبيق الأساتذة الخارجي بهذه المنصة عبر واجهة API
                    مؤمنة لجلب الأقسام وإرسال الغيابات لحظياً.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    تتبع فوري وتنبيهات للغياب
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    كل ورقة مناداة يرسلها الأستاذ تصل لحظياً إلى سجل المتوسطة
                    مع تنبيهات عند تجاوز حد الغيابات غير المبررة.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 max-w-md mx-auto w-full">
              {checkingStatus ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  جاري التحقق من إعداد النظام...
                </div>
              ) : isFirstRunSetup ? (
                <form onSubmit={handleBootstrapAdmin} className="space-y-4">
                  <div className="border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-2 text-teal-700 text-xs font-semibold mb-1">
                      <KeyRound className="w-4 h-4" />
                      <span>الإعداد الأول للمتوسطة</span>
                    </div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      إنشاء حساب الإدارة الموحد
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      عيّن اسم المستخدم وكلمة المرور لحساب إدارة المتوسطة، وبعدها
                      يمكنك إنشاء حسابات الأساتذة من الداخل.
                    </p>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs"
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
                      placeholder="مثال: متوسطة النجاح"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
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
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700 text-left"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      كلمة المرور (6 أحرف على الأقل)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700 text-left"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer disabled:opacity-60 min-h-[44px]"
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
                      أدخل اسم المستخدم وكلمة المرور (للإدارة أو مشرف التربية).
                    </p>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs"
                    >
                      {error}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      اسم المستخدم
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        dir="ltr"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="admin أو اسم مستخدم مشرف التربية"
                        className="w-full pr-9 pl-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700 text-left"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      كلمة المرور
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        dir="ltr"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full pr-9 pl-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700 text-left"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer disabled:opacity-60 min-h-[44px]"
                  >
                    {submitting ? 'جاري التحقق...' : 'دخول'}
                  </button>

                  <div className="pt-2 flex items-center gap-2 text-xs text-slate-500">
                    <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                    <span>
                      مخصص لحساب الإدارة ومشرفي التربية لمتابعة الغيابات وقسم
                      المداومة
                    </span>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>منصة حاضر لإدارة الغيابات المدرسية</span>
          <span>حساب إدارة موحد · حسابات لمشرفي التربية والأساتذة</span>
        </div>
      </footer>
    </div>
  );
}
