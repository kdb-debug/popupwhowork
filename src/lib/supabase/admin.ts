import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { resolveSecret, supabasePublic } from './env';

/** 서비스 키 클라이언트. 서버에서만 사용하며, 권한 검사는 호출하는 쪽에서 반드시 먼저 한다. */
export function adminDb() {
  const secret = resolveSecret({
    appUrl: process.env.NEXT_PUBLIC_APP_SUPABASE_URL,
    appSecret: process.env.APP_SUPABASE_SECRET_KEY,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  return createClient(supabasePublic().url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
