export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

export type IssuedAbsenceNoticeStage =
  | 'notice_1'
  | 'notice_2'
  | 'formal_warning'
  | 'strike_off';

export type AbsenceEscalationStage =
  | 'normal'
  | 'monitoring'
  | IssuedAbsenceNoticeStage;

export interface IssuedAbsenceNoticeItem {
  id: number;
  studentId: number;
  stage: IssuedAbsenceNoticeStage;
  absentDaysAtIssue: number;
  issuedByName: string;
  notes: string;
  issuedAt: string;
}

export interface StudentAbsenceAlertItem {
  studentId: number;
  studentName: string;
  studentCode: string;
  guardianName: string;
  guardianPhone: string;
  className: string;
  classId: number;
  gradeLevel: string;
  absentDaysCount: number;
  unexcusedCount: number;
  excusedCount: number;
  lateCount: number;
  totalSessions: number;
  lastUnexplainedDate: string;
  absentDates: string[];
  escalationStage: AbsenceEscalationStage;
  nextStage: IssuedAbsenceNoticeStage | null;
  daysToNextStage: number | null;
  pendingAction: boolean;
  issuedNotices: IssuedAbsenceNoticeItem[];
}

export interface AccountProfile {
  id: number;
  username: string;
  fullName: string;
  role: 'admin' | 'teacher' | 'supervisor' | string;
  subject: string;
  isActive: boolean;
}

export interface TeacherAccountItem extends AccountProfile {
  createdAt: string;
  assignedClassIds: number[];
  assignedClassesCount: number;
  assignedClassNames: string[];
}

export interface SupervisorAccountItem extends AccountProfile {
  createdAt: string;
  dutySessionsCount: number;
}

export interface StaffTeacherOption {
  id: number;
  fullName: string;
  subject: string;
}

export interface ClassItem {
  id: number;
  name: string;
  gradeLevel: string;
  subject: string;
  room: string;
  teacherName: string;
  teacherAccountId: number | null;
  createdAt: string;
  studentCount: number;
  todaySessionsCount: number;
  isOwner: boolean;
}

export interface StudentItem {
  id: number;
  classId: number;
  studentCode: string;
  fullName: string;
  guardianName: string;
  guardianPhone: string;
  createdAt: string;
  stats: {
    present: number;
    absent: number;
    late: number;
    excused: number;
    absentDaysCount?: number;
  };
  escalationStage?: AbsenceEscalationStage;
}

export interface AttendanceSessionInfo {
  id: number;
  classId: number;
  date: string;
  period: string;
  subject: string;
  teacherUid: string;
  teacherName: string;
  isDutyCover?: boolean;
  absentTeacherName?: string;
  supervisorAccountId?: number | null;
  supervisorName?: string;
  notes: string;
  submittedAt: string;
}

export interface DutySessionItem {
  id: number;
  classId: number;
  className: string;
  gradeLevel: string;
  room: string;
  date: string;
  period: string;
  subject: string;
  absentTeacherName: string;
  supervisorAccountId: number | null;
  supervisorName: string;
  notes: string;
  submittedAt: string;
  counts: {
    present: number;
    absent: number;
    late: number;
    excused: number;
  };
}

export interface RosterEntry {
  student: {
    id: number;
    classId: number;
    studentCode: string;
    fullName: string;
    guardianName: string;
    guardianPhone: string;
  };
  recordId: number | null;
  status: AttendanceStatus;
  justification: string;
  isJustified?: boolean;
}

export interface AttendanceLogItem {
  id: number;
  sessionId: number;
  classId: number;
  studentId: number;
  date: string;
  period: string;
  status: AttendanceStatus;
  justification: string;
  recordedByName: string;
  updatedAt: string;
  studentName: string;
  studentCode: string;
  guardianName: string;
  guardianPhone: string;
  className: string;
  gradeLevel: string;
  subject: string;
  isDutyCover?: boolean;
  absentTeacherName?: string;
  supervisorName?: string;
}

export interface AnalyticsSummary {
  totalClasses: number;
  totalStudents: number;
  alertThreshold: number;
  exceededAlertsCount: number;
  approachingAlertsCount: number;
  today: {
    totalMarked: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    attendanceRate: number;
    sessionsSubmittedToday: number;
  };
  trend7Days: Array<{
    date: string;
    present: number;
    absent: number;
    late: number;
    excused: number;
    total: number;
    rate: number | null;
  }>;
  chronicAbsentees: Array<{
    studentId: number;
    studentName: string;
    studentCode: string;
    guardianName: string;
    guardianPhone: string;
    className: string;
    classId: number;
    unexcusedCount: number;
    excusedCount: number;
    lateCount: number;
    totalSessions: number;
    lastUnexplainedDate: string;
    alertLevel: 'critical' | 'exceeded' | 'approaching' | 'normal';
    excessCount: number;
  }>;
  escalationSummary: {
    notice1Count: number;
    notice2Count: number;
    formalWarningCount: number;
    strikeOffCount: number;
    monitoringCount: number;
    activeAlertsCount: number;
    pendingActionCount: number;
  };
  absenceAlerts: StudentAbsenceAlertItem[];
  recentSessions: Array<{
    id: number;
    classId: number;
    className: string;
    gradeLevel: string;
    date: string;
    period: string;
    subject: string;
    teacherName: string;
    isDutyCover?: boolean;
    absentTeacherName?: string;
    supervisorName?: string;
    notes: string;
    submittedAt: string;
    counts: {
      absent: number;
      late: number;
      excused: number;
      present: number;
    };
  }>;
  classBreakdown: Array<{
    id: number;
    name: string;
    gradeLevel: string;
    teacherName: string;
    studentCount: number;
    absent: number;
    late: number;
    excused: number;
    attendanceRate: number;
  }>;
  pendingJustifications: Array<{
    recordId: number;
    sessionId: number;
    studentId: number;
    studentName: string;
    studentCode: string;
    guardianName: string;
    guardianPhone: string;
    classId: number;
    className: string;
    date: string;
    period: string;
    status: AttendanceStatus;
    justification: string;
    recordedByName: string;
  }>;
}

export type SubstitutionReasonType = 'absent_teacher' | 'free_slot';

export interface TeacherScheduleSlotItem {
  id: number;
  teacherAccountId: number;
  teacherName: string;
  teacherSubject: string;
  classId: number;
  className: string;
  gradeLevel: string;
  classRoom: string;
  dayOfWeek: number; // 0 = Sunday .. 4 = Thursday
  period: string;
  room: string;
  subject: string;
}

export interface SessionSubstitutionItem {
  id: number;
  substituteTeacherId: number;
  substituteTeacherName: string;
  classId: number;
  className: string;
  gradeLevel: string;
  date: string;
  period: string;
  room: string;
  subject: string;
  reasonType: SubstitutionReasonType;
  absentTeacherId: number | null;
  absentTeacherName: string;
  originalDate: string;
  originalPeriod: string;
  notes: string;
  createdAt: string;
}

export interface ResolvedTeacherSlot {
  source: 'regular' | 'substitution';
  date: string;
  dayOfWeek: number;
  period: string;
  classId: number;
  className: string;
  gradeLevel: string;
  room: string;
  subject: string;
  isSubstitution: boolean;
  substitutionId: number | null;
  reasonType: SubstitutionReasonType | null;
  absentTeacherName: string;
  originalDate: string;
  originalPeriod: string;
  notes: string;
  sessionSubmitted: boolean;
  submittedAt: string | null;
}

export interface TeacherActiveSlotResponse {
  date: string;
  time: string;
  dayOfWeek: number; // 0..6
  isWeekend: boolean;
  timeStatus: 'in_period' | 'break' | 'before_hours' | 'after_hours' | 'weekend';
  matchedPeriod: string | null;
  nextPeriod: string | null;
  activeSlot: ResolvedTeacherSlot | null;
  todaySlots: ResolvedTeacherSlot[];
}

export interface ClassFreeSlotInfo {
  classId: number;
  className: string;
  gradeLevel: string;
  defaultRoom: string;
  freePeriods: string[];
  occupiedSlots: Array<{
    period: string;
    teacherId: number;
    teacherName: string;
    subject: string;
    room: string;
    isSubstitution: boolean;
  }>;
}
