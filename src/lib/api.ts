import type {
  AbsenceEscalationStage,
  AttendanceLogItem,
  IssuedAbsenceNoticeStage,
} from '../types.ts';

let inMemoryAuthToken: string | null = null;

export function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
  return configured.trim().replace(/\/+$/, '');
}

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const baseUrl = getApiBaseUrl();
  const targetUrl = url.startsWith('http') ? url : `${baseUrl}${url}`;

  const response = await fetch(targetUrl, {
    ...options,
    credentials: baseUrl ? 'omit' : 'same-origin',
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'تعذر تنفيذ العملية، يرجى المحاولة مجدداً.');
  }
  return data as T;
}

export const STATUS_LABELS: Record<string, string> = {
  present: 'حاضر',
  absent: 'غائب',
  late: 'متأخر',
  excused: 'غائب مبرر',
};

export const ISSUED_NOTICE_STAGES: IssuedAbsenceNoticeStage[] = [
  'notice_1',
  'notice_2',
  'formal_warning',
  'strike_off',
];

export const ABSENCE_ESCALATION_META: Record<
  AbsenceEscalationStage,
  {
    label: string;
    shortLabel: string;
    documentTitle: string;
    thresholdDays: number;
    ruleText: string;
    legalBody: string;
  }
> = {
  normal: {
    label: 'منضبط',
    shortLabel: 'منضبط',
    documentTitle: '',
    thresholdDays: 0,
    ruleText: 'لا يوجد غياب غير مبرر',
    legalBody: '',
  },
  monitoring: {
    label: 'قيد المراقبة (أقل من 3 أيام)',
    shortLabel: 'قيد المراقبة',
    documentTitle: '',
    thresholdDays: 1,
    ruleText: 'أقل من 3 أيام غياب غير مبرر',
    legalBody: '',
  },
  notice_1: {
    label: 'إشعار 1 (3 أيام غياب)',
    shortLabel: 'إشعار 1',
    documentTitle: 'إشعار أول بالغياب',
    thresholdDays: 3,
    ruleText: 'عند غياب التلميذ 3 أيام غير مبررة',
    legalBody:
      'ليكن في علمكم أن التلميذ(ة) المذكور(ة) أعلاه قد تغيّب(ت) عن الدراسة لمدة 3 أيام فأكثر دون مبرر مقبول، وعليه يرجى التقرب من إدارة المتوسطة في أقرب وقت لتقديم التبرير اللازم ومراجعة وضعيته(ـا) الدراسية.',
  },
  notice_2: {
    label: 'إشعار 2 (7 أيام بعد الإشعار 1)',
    shortLabel: 'إشعار 2',
    documentTitle: 'إشعار ثانٍ بالغياب',
    thresholdDays: 10,
    ruleText: 'بعد غياب 7 أيام إضافية من الإشعار 1 (10 أيام)',
    legalBody:
      'نظراً لاستمرار غياب التلميذ(ة) لمدة 7 أيام إضافية بعد الإشعار الأول (بلوغ 10 أيام غياب دون تبرير)، نوجه لكم هذا الإشعار الثاني بضرورة الحضور الفوري لإدارة المتوسطة مصحوبين بالوثائق المبررة للغياب.',
  },
  formal_warning: {
    label: 'إعذار (15 يوماً بعد الإشعار 2)',
    shortLabel: 'إعذار',
    documentTitle: 'إعذار رسمي بالغياب غير المبرر',
    thresholdDays: 25,
    ruleText: 'بعد 15 يوماً من الإشعار 2 (25 يوماً)',
    legalBody:
      'بناءً على عدم استجابتكم للإشعارين الأول والثاني وبلوغ مدة الغياب 15 يوماً بعد الإشعار الثاني (25 يوماً فأكثر دون مبرر)، يُعتبر هذا إشعاراً رسمياً بالإعذار قبل مباشرة إجراءات الشطب القانونية في حال عدم الالتحاق وتبرير الغياب.',
  },
  strike_off: {
    label: 'الشطب (32 يوم غياب)',
    shortLabel: 'الشطب',
    documentTitle: 'مقرر شطب تلميذ بسبب الغياب',
    thresholdDays: 32,
    ruleText: 'عند بلوغ 32 يوم غياب غير مبرر',
    legalBody:
      'تطبيقاً للتنظيم المدرسي المعمول به ونظراً لبلوغ غيابات التلميذ(ة) غير المبررة 32 يوماً فأكثر دون استجابة للإشعارات والإعذار الموجه، تقرّر شطب التلميذ(ة) من قوائم المتوسطة ابتداءً من تاريخ تحرير هذا المقرر.',
  },
};

export const PERIOD_OPTIONS = [
  '08:00 - 09:00',
  '09:00 - 10:00',
  '10:15 - 11:15',
  '11:15 - 12:15',
  '13:30 - 14:30',
  '14:30 - 15:30',
  '15:30 - 16:30',
];

export const MIDDLE_SCHOOL_GRADES = [
  'الأولى متوسط',
  'الثانية متوسط',
  'الثالثة متوسط',
  'الرابعة متوسط',
];

export const MIDDLE_SCHOOL_SUBJECTS = [
  'اللغة العربية',
  'الرياضيات',
  'اللغة الفرنسية',
  'اللغة الإنجليزية',
  'العلوم الطبيعية',
  'الفيزياء والتكنولوجيا',
  'التاريخ والجغرافيا',
  'التربية الإسلامية',
  'التربية المدنية',
  'الإعلام الآلي',
  'التربية البدنية والرياضية',
  'التربية التشكيلية',
  'التربية الموسيقية',
  'اللغة الأمازيغية',
];

export function isWeekendDate(dateStr: string): boolean {
  if (!dateStr) return false;
  try {
    const day = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
    return day === 5 || day === 6; // الجمعة (5) والسبت (6) عطلة أسبوعية
  } catch {
    return false;
  }
}

export function getDefaultSchoolDate(): string {
  const d = new Date();
  while (d.getUTCDay() === 5 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return d.toISOString().slice(0, 10);
}

export function formatArabicDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const d = new Date(`${dateStr}T00:00:00`);
    return new Intl.DateTimeFormat('ar-DZ', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(d);
  } catch {
    return dateStr;
  }
}

export function formatShortDay(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const d = new Date(`${dateStr}T00:00:00`);
    return new Intl.DateTimeFormat('ar-DZ', {
      weekday: 'short',
    }).format(d);
  } catch {
    return dateStr;
  }
}

export function exportLogsToCsv(logs: AttendanceLogItem[], filename: string) {
  const headers = [
    'التاريخ',
    'الحصة',
    'الرمز',
    'اسم التلميذ',
    'القسم',
    'المادة',
    'الحالة',
    'التبرير / الملاحظة',
    'هاتف الولي',
    'مسجل من طرف',
    'الأستاذ الغائب (في المداومة)',
  ];

  const escapeCell = (val: string) => {
    const str = String(val || '').replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = logs.map((log) =>
    [
      log.date,
      log.period,
      log.studentCode,
      log.studentName,
      log.className,
      log.subject,
      STATUS_LABELS[log.status] || log.status,
      log.justification,
      log.guardianPhone,
      log.recordedByName,
      log.isDutyCover ? log.absentTeacherName || '' : '',
    ]
      .map(escapeCell)
      .join(',')
  );

  const csvContent =
    '\uFEFF' + [headers.map(escapeCell).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
