import { getRequestDbHelpers } from './index.ts';

let schemaVerifiedInIsolate = false;

const NEON_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "school_settings" (
    "id" serial PRIMARY KEY NOT NULL,
    "absence_alert_threshold" integer DEFAULT 2 NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS "accounts" (
    "id" serial PRIMARY KEY NOT NULL,
    "username" text NOT NULL,
    "full_name" text NOT NULL,
    "role" text DEFAULT 'teacher' NOT NULL,
    "subject" text DEFAULT '' NOT NULL,
    "password_hash" text NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "accounts_username_unique" UNIQUE("username")
  );`,
  `CREATE TABLE IF NOT EXISTS "users" (
    "id" serial PRIMARY KEY NOT NULL,
    "uid" text NOT NULL,
    "email" text NOT NULL,
    "full_name" text DEFAULT '' NOT NULL,
    "role" text DEFAULT 'teacher' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "users_uid_unique" UNIQUE("uid")
  );`,
  `CREATE TABLE IF NOT EXISTS "classes" (
    "id" serial PRIMARY KEY NOT NULL,
    "name" text NOT NULL,
    "grade_level" text NOT NULL,
    "subject" text NOT NULL,
    "room" text DEFAULT '' NOT NULL,
    "teacher_name" text DEFAULT '' NOT NULL,
    "teacher_email" text DEFAULT '' NOT NULL,
    "teacher_account_id" integer,
    "created_by_uid" text DEFAULT 'school' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "classes_teacher_account_id_accounts_id_fk"
      FOREIGN KEY ("teacher_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null
  );`,
  `CREATE TABLE IF NOT EXISTS "students" (
    "id" serial PRIMARY KEY NOT NULL,
    "class_id" integer NOT NULL,
    "student_code" text NOT NULL,
    "full_name" text NOT NULL,
    "guardian_name" text DEFAULT '' NOT NULL,
    "guardian_phone" text DEFAULT '' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "students_class_id_classes_id_fk"
      FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade
  );`,
  `CREATE TABLE IF NOT EXISTS "attendance_sessions" (
    "id" serial PRIMARY KEY NOT NULL,
    "class_id" integer NOT NULL,
    "date" text NOT NULL,
    "period" text NOT NULL,
    "subject" text DEFAULT '' NOT NULL,
    "teacher_uid" text NOT NULL,
    "teacher_name" text NOT NULL,
    "is_duty_cover" boolean DEFAULT false NOT NULL,
    "absent_teacher_name" text DEFAULT '' NOT NULL,
    "supervisor_account_id" integer,
    "supervisor_name" text DEFAULT '' NOT NULL,
    "notes" text DEFAULT '' NOT NULL,
    "submitted_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "attendance_sessions_class_id_classes_id_fk"
      FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade,
    CONSTRAINT "attendance_sessions_supervisor_account_id_accounts_id_fk"
      FOREIGN KEY ("supervisor_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "attendance_sessions_class_date_period_idx"
    ON "attendance_sessions" ("class_id", "date", "period");`,
  `CREATE TABLE IF NOT EXISTS "attendance_records" (
    "id" serial PRIMARY KEY NOT NULL,
    "session_id" integer NOT NULL,
    "class_id" integer NOT NULL,
    "student_id" integer NOT NULL,
    "date" text NOT NULL,
    "period" text NOT NULL,
    "status" text NOT NULL,
    "justification" text DEFAULT '' NOT NULL,
    "recorded_by_uid" text NOT NULL,
    "recorded_by_name" text NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "attendance_records_session_id_attendance_sessions_id_fk"
      FOREIGN KEY ("session_id") REFERENCES "public"."attendance_sessions"("id") ON DELETE cascade,
    CONSTRAINT "attendance_records_class_id_classes_id_fk"
      FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade,
    CONSTRAINT "attendance_records_student_id_students_id_fk"
      FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "attendance_records_session_student_idx"
    ON "attendance_records" ("session_id", "student_id");`,
];

const TEACHER_ASSIGNMENTS_MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS "teacher_class_assignments" (
    "id" serial PRIMARY KEY NOT NULL,
    "teacher_account_id" integer NOT NULL,
    "class_id" integer NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "teacher_class_assignments_teacher_account_id_accounts_id_fk"
      FOREIGN KEY ("teacher_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade,
    CONSTRAINT "teacher_class_assignments_class_id_classes_id_fk"
      FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "teacher_class_assignments_teacher_class_idx"
    ON "teacher_class_assignments" ("teacher_account_id", "class_id");`,
  `INSERT INTO "teacher_class_assignments" ("teacher_account_id", "class_id")
    SELECT "teacher_account_id", "id"
    FROM "classes"
    WHERE "teacher_account_id" IS NOT NULL
    ON CONFLICT ("teacher_account_id", "class_id") DO NOTHING;`,
];

const ATTENDANCE_SESSION_DUTY_MIGRATIONS = [
  `ALTER TABLE "attendance_sessions" ADD COLUMN IF NOT EXISTS "is_duty_cover" boolean DEFAULT false NOT NULL;`,
  `ALTER TABLE "attendance_sessions" ADD COLUMN IF NOT EXISTS "absent_teacher_name" text DEFAULT '' NOT NULL;`,
  `ALTER TABLE "attendance_sessions" ADD COLUMN IF NOT EXISTS "supervisor_account_id" integer REFERENCES "public"."accounts"("id") ON DELETE set null;`,
  `ALTER TABLE "attendance_sessions" ADD COLUMN IF NOT EXISTS "supervisor_name" text DEFAULT '' NOT NULL;`,
];

const STUDENT_ABSENCE_NOTICES_MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS "student_absence_notices" (
    "id" serial PRIMARY KEY NOT NULL,
    "student_id" integer NOT NULL,
    "stage" text NOT NULL,
    "absent_days_at_issue" integer DEFAULT 0 NOT NULL,
    "issued_by_account_id" integer,
    "issued_by_name" text DEFAULT '' NOT NULL,
    "notes" text DEFAULT '' NOT NULL,
    "issued_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "student_absence_notices_student_id_students_id_fk"
      FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade,
    CONSTRAINT "student_absence_notices_issued_by_account_id_accounts_id_fk"
      FOREIGN KEY ("issued_by_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "student_absence_notices_student_stage_idx"
    ON "student_absence_notices" ("student_id", "stage");`,
];

const TEACHER_SCHEDULES_AND_SUBSTITUTIONS_MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS "teacher_schedules" (
    "id" serial PRIMARY KEY NOT NULL,
    "teacher_account_id" integer NOT NULL,
    "class_id" integer NOT NULL,
    "day_of_week" integer NOT NULL,
    "period" text NOT NULL,
    "room" text DEFAULT '' NOT NULL,
    "subject" text DEFAULT '' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "teacher_schedules_teacher_account_id_accounts_id_fk"
      FOREIGN KEY ("teacher_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade,
    CONSTRAINT "teacher_schedules_class_id_classes_id_fk"
      FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "teacher_schedules_teacher_day_period_idx"
    ON "teacher_schedules" ("teacher_account_id", "day_of_week", "period");`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "teacher_schedules_class_day_period_idx"
    ON "teacher_schedules" ("class_id", "day_of_week", "period");`,
  `CREATE TABLE IF NOT EXISTS "session_substitutions" (
    "id" serial PRIMARY KEY NOT NULL,
    "substitute_teacher_id" integer NOT NULL,
    "class_id" integer NOT NULL,
    "date" text NOT NULL,
    "period" text NOT NULL,
    "room" text DEFAULT '' NOT NULL,
    "subject" text DEFAULT '' NOT NULL,
    "reason_type" text DEFAULT 'free_slot' NOT NULL,
    "absent_teacher_id" integer,
    "absent_teacher_name" text DEFAULT '' NOT NULL,
    "original_date" text DEFAULT '' NOT NULL,
    "original_period" text DEFAULT '' NOT NULL,
    "notes" text DEFAULT '' NOT NULL,
    "created_by_account_id" integer,
    "created_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "session_substitutions_substitute_teacher_id_accounts_id_fk"
      FOREIGN KEY ("substitute_teacher_id") REFERENCES "public"."accounts"("id") ON DELETE cascade,
    CONSTRAINT "session_substitutions_class_id_classes_id_fk"
      FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade,
    CONSTRAINT "session_substitutions_absent_teacher_id_accounts_id_fk"
      FOREIGN KEY ("absent_teacher_id") REFERENCES "public"."accounts"("id") ON DELETE set null,
    CONSTRAINT "session_substitutions_created_by_account_id_accounts_id_fk"
      FOREIGN KEY ("created_by_account_id") REFERENCES "public"."accounts"("id") ON DELETE set null
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "session_substitutions_class_date_period_idx"
    ON "session_substitutions" ("class_id", "date", "period");`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "session_substitutions_teacher_date_period_idx"
    ON "session_substitutions" ("substitute_teacher_id", "date", "period");`,
];

export async function ensureNeonSchemaReady(): Promise<void> {
  if (schemaVerifiedInIsolate) {
    return;
  }

  const { queryRaw, isNeonTarget } = getRequestDbHelpers();
  if (!isNeonTarget) {
    schemaVerifiedInIsolate = true;
    return;
  }

  // Fast read-only check so existing Neon databases with data are never touched unnecessarily
  const check = await queryRaw(
    `SELECT
      to_regclass('public.accounts') AS accounts_tbl,
      to_regclass('public.school_settings') AS settings_tbl,
      to_regclass('public.attendance_sessions') AS sessions_tbl,
      to_regclass('public.teacher_class_assignments') AS assignments_tbl,
      to_regclass('public.student_absence_notices') AS notices_tbl,
      to_regclass('public.teacher_schedules') AS schedules_tbl,
      to_regclass('public.session_substitutions') AS substitutions_tbl,
      (SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'attendance_sessions' AND column_name = 'is_duty_cover' LIMIT 1) AS duty_col;`
  );
  const row = check.rows[0];
  if (row?.accounts_tbl && row?.settings_tbl && row?.sessions_tbl) {
    if (!row?.duty_col) {
      for (const alterSql of ATTENDANCE_SESSION_DUTY_MIGRATIONS) {
        await queryRaw(alterSql);
      }
    }
    if (!row?.assignments_tbl) {
      for (const assignSql of TEACHER_ASSIGNMENTS_MIGRATIONS) {
        await queryRaw(assignSql);
      }
    }
    if (!row?.notices_tbl) {
      for (const noticeSql of STUDENT_ABSENCE_NOTICES_MIGRATIONS) {
        await queryRaw(noticeSql);
      }
    }
    if (!row?.schedules_tbl || !row?.substitutions_tbl) {
      for (const schedSql of TEACHER_SCHEDULES_AND_SUBSTITUTIONS_MIGRATIONS) {
        await queryRaw(schedSql);
      }
    }
    schemaVerifiedInIsolate = true;
    return;
  }

  for (const ddl of NEON_SCHEMA_STATEMENTS) {
    await queryRaw(ddl);
  }
  for (const alterSql of ATTENDANCE_SESSION_DUTY_MIGRATIONS) {
    await queryRaw(alterSql);
  }
  for (const assignSql of TEACHER_ASSIGNMENTS_MIGRATIONS) {
    await queryRaw(assignSql);
  }
  for (const noticeSql of STUDENT_ABSENCE_NOTICES_MIGRATIONS) {
    await queryRaw(noticeSql);
  }
  for (const schedSql of TEACHER_SCHEDULES_AND_SUBSTITUTIONS_MIGRATIONS) {
    await queryRaw(schedSql);
  }
  schemaVerifiedInIsolate = true;
}
