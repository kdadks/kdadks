const { createClient } = require('@supabase/supabase-js');

// Initialize Supabase client for webhook functions
const supabase = createClient(
  process.env.VITE_SUPABASE_URL || 'https://your-project.supabase.co',
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'your-publishable-key',
  {
    db: {
      schema: 'kdadks'
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);

module.exports = { supabase };
