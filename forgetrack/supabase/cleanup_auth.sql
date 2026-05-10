-- CLEANUP SCRIPT FOR AUTH
-- Run this in your Supabase SQL Editor to remove the corrupted/manual users.
-- This will allow the seeding script to recreate them correctly.

-- 1. Truncate auth.users (This will cascade to public.users if RLS/Triggers are set)
-- Note: On some Supabase projects, you might need to use the 'auth' schema explicitly.
DELETE FROM auth.users;

-- 2. Optional: If you want to reset the students table as well to ensure a clean state
-- DELETE FROM public.students;
