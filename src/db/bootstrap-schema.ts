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
    "notes" text DEFAULT '' NOT NULL,
    "submitted_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "attendance_sessions_class_id_classes_id_fk"
      FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade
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
    `SELECT to_regclass('public.accounts') AS accounts_tbl, to_regclass('public.school_settings') AS settings_tbl;`
  );
  const row = check.rows[0];
  if (row?.accounts_tbl && row?.settings_tbl) {
    schemaVerifiedInIsolate = true;
    return;
  }

  for (const ddl of NEON_SCHEMA_STATEMENTS) {
    await queryRaw(ddl);
  }
  schemaVerifiedInIsolate = true;
}
