import 'server-only';
import { createClient } from '@supabase/supabase-js';

/** 서비스 키 클라이언트. 서버에서만 사용하며, 권한 검사는 호출하는 쪽에서 반드시 먼저 한다. */
export function adminDb() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
