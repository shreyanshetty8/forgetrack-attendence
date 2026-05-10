import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

// Load environment variables manually
const envPath = path.resolve('.env.local');
if (!fs.existsSync(envPath)) {
  console.error('.env.local file not found');
  process.exit(1);
}

const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const [key, ...rest] = line.split('=');
  const value = rest.join('=');
  if (key && value) env[key.trim()] = value.trim();
});

const supabaseUrl = env.VITE_SUPABASE_URL;
const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

// Initialize Supabase Client with Service Role Key
const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

async function seedAuth() {
  console.log('--- Starting Auth Seeding ---');

  // 1. Create Mentors
  const mentors = [
    { email: 'nischay@theboringpeople.in', password: 'password123', name: 'Nischay' },
    { email: 'varun@theboringpeople.in', password: 'password123', name: 'Varun' }
  ];

  for (const mentor of mentors) {
    console.log(`Creating Mentor: ${mentor.email}...`);
    const { data, error } = await supabase.auth.admin.createUser({
      email: mentor.email,
      password: mentor.password,
      email_confirm: true,
      user_metadata: { 
        role: 'mentor', 
        display_name: mentor.name 
      }
    });

    if (error) {
      if (error.message.includes('already registered')) {
        console.log(`Mentor ${mentor.email} already exists.`);
      } else {
        console.error(`Error creating mentor ${mentor.email}:`, error.message);
      }
    } else {
      console.log(`Mentor ${mentor.email} created successfully.`);
    }
  }

  // 2. Create Students from Database
  console.log('\nFetching students from public.students table...');
  const { data: students, error: studentError } = await supabase
    .from('students')
    .select('id, name, usn');

  if (studentError) {
    console.error('Error fetching students:', studentError.message);
    return;
  }

  console.log(`Found ${students.length} students. Creating auth accounts...`);

  for (const student of students) {
    const email = `${student.usn.toLowerCase()}@forge.local`;
    console.log(`Creating Student: ${email}...`);
    
    const { data, error } = await supabase.auth.admin.createUser({
      email: email,
      password: student.usn, // Default password is USN
      email_confirm: true,
      user_metadata: { 
        role: 'student', 
        student_id: student.id,
        display_name: student.name 
      }
    });

    if (error) {
      if (error.message.includes('already registered')) {
        console.log(`Student ${email} already exists.`);
      } else {
        console.error(`Error creating student ${email}:`, error.message);
      }
    } else {
      console.log(`Student ${email} created successfully.`);
    }
  }

  console.log('\n--- Auth Seeding Completed ---');
}

seedAuth();
