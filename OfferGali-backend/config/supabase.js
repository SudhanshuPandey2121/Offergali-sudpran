import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseServiceRoleKey = process.env.VITE_SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceRoleKey) {
  throw new Error('Missing Supabase configuration. Please check your .env file.');
}

export const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);

// Test Supabase connection
(async () => {
  try {
    // Perform a simple query to test the connection (select 1)
    const { error } = await supabase.from('users').select('id').limit(1);
    if (error) {
      console.error('Supabase connection failed:', error.message);
    } else {
      console.log('Supabase connection established successfully.');
    }
  } catch (err) {
    console.error('Error testing Supabase connection:', err);
  }
})();
