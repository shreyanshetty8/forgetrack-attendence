-- SEED SCRIPT FOR FORGETRACK

-- Insert test mentor
-- Assuming auth.users insertion for mentor (password: password123)
INSERT INTO auth.users (id, instance_id, email, raw_user_meta_data, encrypted_password, aud, role, created_at, updated_at)
VALUES (
  uuid_generate_v4(),
  '00000000-0000-0000-0000-000000000000',
  'nischay@theboringpeople.in',
  json_build_object('role', 'mentor', 'display_name', 'Nischay')::jsonb,
  crypt('password123', gen_salt('bf')),
  'authenticated',
  'authenticated',
  now(),
  now()
);

INSERT INTO auth.users (id, instance_id, email, raw_user_meta_data, encrypted_password, aud, role, created_at, updated_at)
VALUES (
  uuid_generate_v4(),
  '00000000-0000-0000-0000-000000000000',
  'varun@theboringpeople.in',
  json_build_object('role', 'mentor', 'display_name', 'Varun')::jsonb,
  crypt('password123', gen_salt('bf')),
  'authenticated',
  'authenticated',
  now(),
  now()
);

-- Insert Students (trigger will create their auth accounts automatically)
INSERT INTO students (name, usn, branch_code) VALUES
('Abhishek Sharma', '4SH24CS001', 'CS'),
('Divya Kulkarni', '4SH24CS002', 'AI'),
('Ravi Kumar', '4SH24CS003', 'CS'),
('Sneha Reddy', '4SH24CS004', 'IS'),
('Arjun Patel', '4SH24CS005', 'AI'),
('Priya Singh', '4SH24CS006', 'CS'),
('Rahul Verma', '4SH24CS007', 'CS'),
('Anjali Desai', '4SH24CS008', 'IS'),
('Karan Mehta', '4SH24CS009', 'AI'),
('Neha Gupta', '4SH24CS010', 'CS'),
('Rohan Joshi', '4SH24CS011', 'CS'),
('Aarti Iyer', '4SH24CS012', 'IS'),
('Vikram Singh', '4SH24CS013', 'AI'),
('Pooja Nair', '4SH24CS014', 'CS'),
('Amit Shah', '4SH24CS015', 'CS'),
('Swati Rao', '4SH24CS016', 'IS'),
('Nitin Kumar', '4SH24CS017', 'AI'),
('Kavita Menon', '4SH24CS018', 'CS'),
('Suresh Pillai', '4SH24CS019', 'CS'),
('Meera Das', '4SH24CS020', 'IS'),
('Gaurav Bhatia', '4SH24CS021', 'AI'),
('Ritu Agarwal', '4SH24CS022', 'CS'),
('Vivek Nanda', '4SH24CS023', 'CS'),
('Sonali Kapoor', '4SH24CS024', 'IS'),
('Rajeev Khanna', '4SH24CS025', 'AI');

-- Insert Sessions (must be past dates)
INSERT INTO sessions (date, topic, month_number) VALUES
(CURRENT_DATE - INTERVAL '30 days', 'Introduction to AI', 4),
(CURRENT_DATE - INTERVAL '28 days', 'Python Basics for Data Science', 4),
(CURRENT_DATE - INTERVAL '25 days', 'Data Preprocessing', 4),
(CURRENT_DATE - INTERVAL '21 days', 'Linear Regression', 4),
(CURRENT_DATE - INTERVAL '18 days', 'Logistic Regression', 4),
(CURRENT_DATE - INTERVAL '14 days', '8-Layer AI Stack', 5),
(CURRENT_DATE - INTERVAL '11 days', 'Neural Networks', 5),
(CURRENT_DATE - INTERVAL '7 days', 'ReAct Agent Pattern', 5),
(CURRENT_DATE - INTERVAL '5 days', 'pgvector RAG', 5),
(CURRENT_DATE - INTERVAL '3 days', 'Tiered Autonomy Multi-Agent', 5),
(CURRENT_DATE, 'Generative Models', 6);

-- Insert Materials
INSERT INTO materials (session_id, title, type, url)
SELECT id, 'Slides', 'slides', 'https://example.com/slides' FROM sessions;

INSERT INTO materials (session_id, title, type, url)
SELECT id, 'Recording', 'recording', 'https://example.com/recording' FROM sessions;

-- Insert Attendance
-- Simple script to randomly assign true/false for students and sessions
DO $$
DECLARE
  s RECORD;
  sess RECORD;
BEGIN
  FOR s IN SELECT id FROM students LOOP
    FOR sess IN SELECT id FROM sessions LOOP
      INSERT INTO attendance (student_id, session_id, present, marked_by)
      VALUES (s.id, sess.id, random() > 0.2, 'Nischay');
    END LOOP;
  END LOOP;
END;
$$ LANGUAGE plpgsql;

-- Insert sample import log
INSERT INTO import_log (filename, uploaded_by, total_rows, imported_rows, skipped_rows, status) VALUES
('month4_attendance.csv', 'Nischay', 100, 100, 0, 'completed'),
('month5_attendance.csv', 'Nischay', 120, 118, 2, 'completed');
