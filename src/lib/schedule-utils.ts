export const SCHOOL_WEEK_DAYS: Array<{ dayOfWeek: number; label: string; shortLabel: string }> = [
  { dayOfWeek: 0, label: 'الأحد', shortLabel: 'أحد' },
  { dayOfWeek: 1, label: 'الإثنين', shortLabel: 'إثنين' },
  { dayOfWeek: 2, label: 'الثلاثاء', shortLabel: 'ثلاثاء' },
  { dayOfWeek: 3, label: 'الأربعاء', shortLabel: 'أربعاء' },
  { dayOfWeek: 4, label: 'الخميس', shortLabel: 'خميس' },
];

export const SCHOOL_PERIOD_WINDOWS: Array<{
  period: string;
  label: string;
  startMinutes: number;
  endMinutes: number;
}> = [
  { period: '08:00 - 09:00', label: 'الحصة 1', startMinutes: 8 * 60, endMinutes: 9 * 60 },
  { period: '09:00 - 10:00', label: 'الحصة 2', startMinutes: 9 * 60, endMinutes: 10 * 60 },
  { period: '10:15 - 11:15', label: 'الحصة 3', startMinutes: 10 * 60 + 15, endMinutes: 11 * 60 + 15 },
  { period: '11:15 - 12:15', label: 'الحصة 4', startMinutes: 11 * 60 + 15, endMinutes: 12 * 60 + 15 },
  { period: '13:30 - 14:30', label: 'الحصة 5', startMinutes: 13 * 60 + 30, endMinutes: 14 * 60 + 30 },
  { period: '14:30 - 15:30', label: 'الحصة 6', startMinutes: 14 * 60 + 30, endMinutes: 15 * 60 + 30 },
  { period: '15:30 - 16:30', label: 'الحصة 7', startMinutes: 15 * 60 + 30, endMinutes: 16 * 60 + 30 },
];

export function getDayOfWeekFromIsoDate(dateStr: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return -1;
  return new Date(`${dateStr}T00:00:00Z`).getUTCDay();
}

export function getDayLabelAr(dayOfWeek: number): string {
  const found = SCHOOL_WEEK_DAYS.find((d) => d.dayOfWeek === dayOfWeek);
  if (found) return found.label;
  if (dayOfWeek === 5) return 'الجمعة';
  if (dayOfWeek === 6) return 'السبت';
  return '';
}

export function getLocalPhoneDateTime(now = new Date()): {
  date: string;
  time: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const map = new Map(parts.map((p) => [p.type, p.value]));
    const year = map.get('year') || String(now.getFullYear());
    const month = map.get('month') || String(now.getMonth() + 1).padStart(2, '0');
    const day = map.get('day') || String(now.getDate()).padStart(2, '0');
    const rawHour = map.get('hour') || String(now.getHours()).padStart(2, '0');
    const hour = rawHour === '24' ? '00' : rawHour;
    const minute = map.get('minute') || String(now.getMinutes()).padStart(2, '0');
    return {
      date: `${year}-${month}-${day}`,
      time: `${hour}:${minute}`,
    };
  } catch {
    return {
      date: now.toISOString().slice(0, 10),
      time: now.toISOString().slice(11, 16),
    };
  }
}

export function getAlgiersServerDateTime(now = new Date()): {
  date: string;
  time: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Algiers',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const map = new Map(parts.map((p) => [p.type, p.value]));
    const year = map.get('year') || String(now.getUTCFullYear());
    const month = map.get('month') || String(now.getUTCMonth() + 1).padStart(2, '0');
    const day = map.get('day') || String(now.getUTCDate()).padStart(2, '0');
    const rawHour = map.get('hour') || String(now.getUTCHours()).padStart(2, '0');
    const hour = rawHour === '24' ? '00' : rawHour;
    const minute = map.get('minute') || String(now.getUTCMinutes()).padStart(2, '0');
    return {
      date: `${year}-${month}-${day}`,
      time: `${hour}:${minute}`,
    };
  } catch {
    return {
      date: now.toISOString().slice(0, 10),
      time: now.toISOString().slice(11, 16),
    };
  }
}

export function resolveDateTimeToSchoolSlot(
  dateInput?: string,
  timeInput?: string
): {
  date: string;
  time: string;
  dayOfWeek: number;
  isWeekend: boolean;
  timeStatus: 'in_period' | 'break' | 'before_hours' | 'after_hours' | 'weekend';
  matchedPeriod: string | null;
  nextPeriod: string | null;
} {
  const defaults = getAlgiersServerDateTime();
  const date =
    dateInput && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())
      ? dateInput.trim()
      : defaults.date;
  const time =
    timeInput && /^([01]\d|2[0-3]):([0-5]\d)$/.test(timeInput.trim())
      ? timeInput.trim()
      : defaults.time;

  const dayOfWeek = getDayOfWeekFromIsoDate(date);
  const isWeekend = dayOfWeek === 5 || dayOfWeek === 6;

  if (isWeekend) {
    return {
      date,
      time,
      dayOfWeek,
      isWeekend: true,
      timeStatus: 'weekend',
      matchedPeriod: null,
      nextPeriod: null,
    };
  }

  const [hh, mm] = time.split(':').map(Number);
  const totalMinutes = hh * 60 + mm;

  const activeIdx = SCHOOL_PERIOD_WINDOWS.findIndex(
    (w) => totalMinutes >= w.startMinutes && totalMinutes < w.endMinutes
  );

  if (activeIdx !== -1) {
    return {
      date,
      time,
      dayOfWeek,
      isWeekend: false,
      timeStatus: 'in_period',
      matchedPeriod: SCHOOL_PERIOD_WINDOWS[activeIdx].period,
      nextPeriod: SCHOOL_PERIOD_WINDOWS[activeIdx + 1]?.period || null,
    };
  }

  const firstWindow = SCHOOL_PERIOD_WINDOWS[0];
  const lastWindow = SCHOOL_PERIOD_WINDOWS[SCHOOL_PERIOD_WINDOWS.length - 1];

  if (totalMinutes < firstWindow.startMinutes) {
    return {
      date,
      time,
      dayOfWeek,
      isWeekend: false,
      timeStatus: 'before_hours',
      matchedPeriod: null,
      nextPeriod: firstWindow.period,
    };
  }

  if (totalMinutes >= lastWindow.endMinutes) {
    return {
      date,
      time,
      dayOfWeek,
      isWeekend: false,
      timeStatus: 'after_hours',
      matchedPeriod: null,
      nextPeriod: null,
    };
  }

  const upcoming = SCHOOL_PERIOD_WINDOWS.find(
    (w) => w.startMinutes > totalMinutes
  );

  return {
    date,
    time,
    dayOfWeek,
    isWeekend: false,
    timeStatus: 'break',
    matchedPeriod: null,
    nextPeriod: upcoming?.period || null,
  };
}
