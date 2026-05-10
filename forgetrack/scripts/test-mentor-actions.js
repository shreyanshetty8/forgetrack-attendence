import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

const envPath = path.resolve('.env.local');
const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [key, ...rest] = line.split('=');
  const value = rest.join('=');
  if (key && value) env[key.trim()] = value.trim();
});

const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY);

async function testMentorActions() {
  console.log('--- Testing Mentor Actions ---');

  // 1. Login as Mentor
  const { data: { session }, error: loginError } = await supabase.auth.signInWithPassword({
    email: 'nischay@theboringpeople.in',
    password: 'password123'
  });

  if (loginError) {
    console.error('Login failed:', loginError.message);
    return;
  }
  console.log('Login successful as Mentor.');

  // 2. Try to fetch students
  const { data: students, error: studentError } = await supabase.from('students').select('*').limit(5);
  if (studentError) {
    console.error('Failed to fetch students:', studentError.message);
  } else {
    console.log(`Successfully fetched ${students.length} students.`);
  }

  // 3. Try to create a session for today
  const today = new Date().toISOString().split('T')[0];
  const { data: sessData, error: sessError } = await supabase.from('sessions').upsert({
    date: today,
    topic: 'Test Session',
    month_number: 6
  }).select().single();

  if (sessError) {
    console.error('Failed to create/update session:', sessError.message);
  } else {
    console.log('Successfully created/updated session:', sessData.id);

    // 4. Try to mark attendance for the first student
    if (students.length > 0) {
      const { error: attError } = await supabase.from('attendance').upsert({
        student_id: students[0].id,
        session_id: sessData.id,
        present: true,
        marked_by: 'Nischay (Test)'
      });

      if (attError) {
        console.error('Failed to mark attendance:', attError.message);
      } else {
        console.log('Successfully marked attendance!');
      }
    }
  }

  await supabase.auth.signOut();
  console.log('--- Test Complete ---');
}

testMentorActions();
