-- SCHEMA FOR FORGETRACK

-- Enable UUID extension if not exists
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Students Table
CREATE TABLE students (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  usn TEXT UNIQUE NOT NULL,
  admission_number TEXT,
  email TEXT,
  branch_code TEXT NOT NULL,
  batch TEXT DEFAULT '2024-2028',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Sessions Table
CREATE TABLE sessions (
  id SERIAL PRIMARY KEY,
  date DATE NOT NULL UNIQUE,
  topic TEXT NOT NULL,
  month_number INTEGER NOT NULL,
  duration_hours DECIMAL(3,1) DEFAULT 2.0,
  session_type TEXT DEFAULT 'offline',
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. ImportLog Table (needs to exist before attendance)
CREATE TABLE import_log (
  id SERIAL PRIMARY KEY,
  filename TEXT NOT NULL,
  uploaded_by TEXT NOT NULL,
  uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  total_rows INTEGER NOT NULL,
  imported_rows INTEGER NOT NULL,
  skipped_rows INTEGER NOT NULL,
  warnings TEXT,
  column_mapping TEXT,
  status TEXT NOT NULL
);

-- 4. Attendance Table
CREATE TABLE attendance (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  present BOOLEAN NOT NULL,
  marked_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  marked_by TEXT DEFAULT 'system',
  import_id INTEGER REFERENCES import_log(id) ON DELETE SET NULL,
  UNIQUE(student_id, session_id)
);

-- 5. Materials Table
CREATE TABLE materials (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  type TEXT NOT NULL,
  url TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Trigger to sync students -> auth.users
-- This requires users to be managed via Supabase Auth, but we can store custom data in public.users to map to auth.uid
CREATE TABLE public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('mentor', 'student')),
  student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Triggers for Auth / Users sync
-- Function to automatically create a public.users profile when a new user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user() 
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.users (id, email, role, student_id, display_name)
  VALUES (
    new.id, 
    new.email, 
    COALESCE((new.raw_user_meta_data->>'role'), 'student'),
    (new.raw_user_meta_data->>'student_id')::integer,
    COALESCE((new.raw_user_meta_data->>'display_name'), split_part(new.email, '@', 1))
  );
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- Trigger to auto-create auth.users when a student is inserted
-- (This uses Supabase admin API or we assume Supabase allows direct auth.users inserts inside a trigger - typically we might need a separate service, but we can do a basic insert for demo)
-- NOTE: In Supabase, direct inserts to auth.users from public schema is restricted.
-- For a robust approach without external functions, the frontend usually creates the auth account, then links it.
-- We will assume the frontend or a seed script handles auth.user creation for this demo schema,
-- but the prompt explicitly asked for a trigger: "Build an auth trigger that auto-creates a public.users row with role='student' and a linked student_id whenever a new row is inserted into students. Default password = USN."
-- We will use the standard pattern for supabase, utilizing postgres extensions.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE OR REPLACE FUNCTION create_student_auth() 
RETURNS trigger AS $$
DECLARE
  generated_uuid UUID := uuid_generate_v4();
BEGIN
  -- Insert into auth.users (Needs SUPERUSER or special permissions, typically handled in seed or edge function)
  INSERT INTO auth.users (id, instance_id, email, raw_user_meta_data, encrypted_password, aud, role, created_at, updated_at)
  VALUES (
    generated_uuid,
    '00000000-0000-0000-0000-000000000000',
    LOWER(NEW.usn) || '@forge.local',
    json_build_object('role', 'student', 'student_id', NEW.id, 'display_name', NEW.name)::jsonb,
    crypt(NEW.usn, gen_salt('bf')),
    'authenticated',
    'authenticated',
    now(),
    now()
  );
  -- The on_auth_user_created trigger will handle the public.users insert
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_student_created
  AFTER INSERT ON students
  FOR EACH ROW EXECUTE PROCEDURE create_student_auth();

-- Constraints
-- Future dates
ALTER TABLE sessions ADD CONSTRAINT check_no_future_date CHECK (date <= CURRENT_DATE);
ALTER TABLE sessions ADD CONSTRAINT check_min_date CHECK (date >= '2025-08-04');

-- Row Level Security (RLS)
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_log ENABLE ROW LEVEL SECURITY;

-- Mentors have full access. We define 'is_mentor()' helper.
CREATE OR REPLACE FUNCTION is_mentor() RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users 
    WHERE id = auth.uid() AND role = 'mentor'
  );
$$ LANGUAGE sql SECURITY DEFINER;

-- Students can read all sessions
CREATE POLICY "sessions_read_all" ON sessions FOR SELECT USING (true);
CREATE POLICY "sessions_mentor_all" ON sessions FOR ALL USING (is_mentor());

-- Students can read all materials
CREATE POLICY "materials_read_all" ON materials FOR SELECT USING (true);
CREATE POLICY "materials_mentor_all" ON materials FOR ALL USING (is_mentor());

-- Students can only read their own row
CREATE POLICY "students_read_own" ON students FOR SELECT USING (
  id = (SELECT student_id FROM public.users WHERE id = auth.uid())
);
CREATE POLICY "students_mentor_all" ON students FOR ALL USING (is_mentor());

-- Students can only read their own attendance
CREATE POLICY "attendance_read_own" ON attendance FOR SELECT USING (
  student_id = (SELECT student_id FROM public.users WHERE id = auth.uid())
);
CREATE POLICY "attendance_mentor_all" ON attendance FOR ALL USING (is_mentor());

-- Import Logs mentor only
CREATE POLICY "import_log_mentor_all" ON import_log FOR ALL USING (is_mentor());

