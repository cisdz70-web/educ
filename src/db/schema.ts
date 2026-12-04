import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const schoolSettings = pgTable('school_settings', {
  id: serial('id').primaryKey(),
  absenceAlertThreshold: integer('absence_alert_threshold')
    .notNull()
    .default(2),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const accounts = pgTable('accounts', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('teacher'), // 'admin' | 'teacher' | 'supervisor'
  subject: text('subject').notNull().default(''),
  passwordHash: text('password_hash').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  role: text('role').notNull().default('teacher'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const classes = pgTable('classes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  gradeLevel: text('grade_level').notNull(),
  subject: text('subject').notNull().default(''),
  room: text('room').notNull().default(''),
  teacherName: text('teacher_name').notNull().default(''),
  teacherEmail: text('teacher_email').notNull().default(''),
  teacherAccountId: integer('teacher_account_id').references(
    () => accounts.id,
    { onDelete: 'set null' }
  ),
  createdByUid: text('created_by_uid').notNull().default('school'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teacherClassAssignments = pgTable(
  'teacher_class_assignments',
  {
    id: serial('id').primaryKey(),
    teacherAccountId: integer('teacher_account_id')
      .references(() => accounts.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('teacher_class_assignments_teacher_class_idx').on(
      table.teacherAccountId,
      table.classId
    ),
  ]
);

export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  classId: integer('class_id')
    .references(() => classes.id, { onDelete: 'cascade' })
    .notNull(),
  studentCode: text('student_code').notNull(),
  fullName: text('full_name').notNull(),
  guardianName: text('guardian_name').notNull().default(''),
  guardianPhone: text('guardian_phone').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const attendanceSessions = pgTable(
  'attendance_sessions',
  {
    id: serial('id').primaryKey(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(),
    period: text('period').notNull(),
    subject: text('subject').notNull().default(''),
    teacherUid: text('teacher_uid').notNull(),
    teacherName: text('teacher_name').notNull(),
    isDutyCover: boolean('is_duty_cover').notNull().default(false),
    absentTeacherName: text('absent_teacher_name').notNull().default(''),
    supervisorAccountId: integer('supervisor_account_id').references(
      () => accounts.id,
      { onDelete: 'set null' }
    ),
    supervisorName: text('supervisor_name').notNull().default(''),
    notes: text('notes').notNull().default(''),
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_sessions_class_date_period_idx').on(
      table.classId,
      table.date,
      table.period
    ),
  ]
);

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .references(() => attendanceSessions.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(),
    period: text('period').notNull(),
    status: text('status').notNull(),
    justification: text('justification').notNull().default(''),
    recordedByUid: text('recorded_by_uid').notNull(),
    recordedByName: text('recorded_by_name').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_records_session_student_idx').on(
      table.sessionId,
      table.studentId
    ),
  ]
);

export const studentAbsenceNotices = pgTable(
  'student_absence_notices',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    stage: text('stage').notNull(), // 'notice_1' | 'notice_2' | 'formal_warning' | 'strike_off'
    absentDaysAtIssue: integer('absent_days_at_issue').notNull().default(0),
    issuedByAccountId: integer('issued_by_account_id').references(
      () => accounts.id,
      { onDelete: 'set null' }
    ),
    issuedByName: text('issued_by_name').notNull().default(''),
    notes: text('notes').notNull().default(''),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('student_absence_notices_student_stage_idx').on(
      table.studentId,
      table.stage
    ),
  ]
);

export const teacherSchedules = pgTable(
  'teacher_schedules',
  {
    id: serial('id').primaryKey(),
    teacherAccountId: integer('teacher_account_id')
      .references(() => accounts.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: integer('day_of_week').notNull(), // 0 (الأحد) .. 4 (الخميس)
    period: text('period').notNull(),
    room: text('room').notNull().default(''),
    subject: text('subject').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('teacher_schedules_teacher_day_period_idx').on(
      table.teacherAccountId,
      table.dayOfWeek,
      table.period
    ),
    uniqueIndex('teacher_schedules_class_day_period_idx').on(
      table.classId,
      table.dayOfWeek,
      table.period
    ),
  ]
);

export const sessionSubstitutions = pgTable(
  'session_substitutions',
  {
    id: serial('id').primaryKey(),
    substituteTeacherId: integer('substitute_teacher_id')
      .references(() => accounts.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(),
    period: text('period').notNull(),
    room: text('room').notNull().default(''),
    subject: text('subject').notNull().default(''),
    reasonType: text('reason_type').notNull().default('free_slot'), // 'absent_teacher' | 'free_slot'
    absentTeacherId: integer('absent_teacher_id').references(
      () => accounts.id,
      { onDelete: 'set null' }
    ),
    absentTeacherName: text('absent_teacher_name').notNull().default(''),
    originalDate: text('original_date').notNull().default(''),
    originalPeriod: text('original_period').notNull().default(''),
    notes: text('notes').notNull().default(''),
    createdByAccountId: integer('created_by_account_id').references(
      () => accounts.id,
      { onDelete: 'set null' }
    ),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('session_substitutions_class_date_period_idx').on(
      table.classId,
      table.date,
      table.period
    ),
    uniqueIndex('session_substitutions_teacher_date_period_idx').on(
      table.substituteTeacherId,
      table.date,
      table.period
    ),
  ]
);

export const accountsRelations = relations(accounts, ({ many }) => ({
  classes: many(classes),
  classAssignments: many(teacherClassAssignments),
  schedules: many(teacherSchedules),
  substitutions: many(sessionSubstitutions),
}));

export const classesRelations = relations(classes, ({ one, many }) => ({
  teacherAccount: one(accounts, {
    fields: [classes.teacherAccountId],
    references: [accounts.id],
  }),
  teacherAssignments: many(teacherClassAssignments),
  schedules: many(teacherSchedules),
  substitutions: many(sessionSubstitutions),
  students: many(students),
  sessions: many(attendanceSessions),
}));

export const teacherSchedulesRelations = relations(
  teacherSchedules,
  ({ one }) => ({
    teacher: one(accounts, {
      fields: [teacherSchedules.teacherAccountId],
      references: [accounts.id],
    }),
    classItem: one(classes, {
      fields: [teacherSchedules.classId],
      references: [classes.id],
    }),
  })
);

export const sessionSubstitutionsRelations = relations(
  sessionSubstitutions,
  ({ one }) => ({
    substituteTeacher: one(accounts, {
      fields: [sessionSubstitutions.substituteTeacherId],
      references: [accounts.id],
    }),
    classItem: one(classes, {
      fields: [sessionSubstitutions.classId],
      references: [classes.id],
    }),
  })
);

export const teacherClassAssignmentsRelations = relations(
  teacherClassAssignments,
  ({ one }) => ({
    teacher: one(accounts, {
      fields: [teacherClassAssignments.teacherAccountId],
      references: [accounts.id],
    }),
    classItem: one(classes, {
      fields: [teacherClassAssignments.classId],
      references: [classes.id],
    }),
  })
);

export const studentsRelations = relations(students, ({ one, many }) => ({
  classItem: one(classes, {
    fields: [students.classId],
    references: [classes.id],
  }),
  attendanceRecords: many(attendanceRecords),
  absenceNotices: many(studentAbsenceNotices),
}));

export const studentAbsenceNoticesRelations = relations(
  studentAbsenceNotices,
  ({ one }) => ({
    student: one(students, {
      fields: [studentAbsenceNotices.studentId],
      references: [students.id],
    }),
  })
);

export const attendanceSessionsRelations = relations(
  attendanceSessions,
  ({ one, many }) => ({
    classItem: one(classes, {
      fields: [attendanceSessions.classId],
      references: [classes.id],
    }),
    records: many(attendanceRecords),
  })
);

export const attendanceRecordsRelations = relations(
  attendanceRecords,
  ({ one }) => ({
    session: one(attendanceSessions, {
      fields: [attendanceRecords.sessionId],
      references: [attendanceSessions.id],
    }),
    student: one(students, {
      fields: [attendanceRecords.studentId],
      references: [students.id],
    }),
    classItem: one(classes, {
      fields: [attendanceRecords.classId],
      references: [classes.id],
    }),
  })
);
