import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

// Manual env parser
const envPath = path.resolve('.env.local');
const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [key, value] = line.split('=');
  if (key && value) env[key.trim()] = value.trim();
});

const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Missing Supabase keys in .env.local');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testAuth() {
  console.log('Testing Mentor Login...');
  const { data: mentorData, error: mentorError } = await supabase.auth.signInWithPassword({
    email: 'nischay@theboringpeople.in',
    password: 'password123',
  });

  if (mentorError) {
    console.error('Mentor Login Failed:', mentorError.message);
  } else {
    console.log('Mentor Login Successful! User ID:', mentorData.user.id);
  }

  console.log('\nTesting Student Login...');
  const { data: studentData, error: studentError } = await supabase.auth.signInWithPassword({
    email: '4sh24cs001@forge.local',
    password: '4SH24CS001',
  });

  if (studentError) {
    console.error('Student Login Failed:', studentError.message);
  } else {
    console.log('Student Login Successful! User ID:', studentData.user.id);
  }
  
  // Check public table access
  console.log('\nChecking public "sessions" table access...');
  const { data: sessionData, error: sessionError } = await supabase
    .from('sessions')
    .select('*')
    .limit(1);
  
  if (sessionError) {
    console.error('Sessions table query failed:', sessionError.message);
  } else {
    console.log('Sessions table query successful!');
  }
}

testAuth();
