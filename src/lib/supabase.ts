import { createClient } from '@supabase/supabase-js';

// Project: mellow-manager (Mellow for Kids org). The publishable key is public
// by design; every table is protected by row level security on the server.
const SUPABASE_URL = 'https://hyitsdvpzutvfutixfoi.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_BTJIJIId5l8VxMg7tFQb1w_CXEMUjYT';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
