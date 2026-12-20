'use client';
import { createBrowserClient } from '@supabase/ssr';
import { supabasePublic } from './env';

export function browserClient() {
  const { url, key } = supabasePublic();
  return createBrowserClient(url, key);
}
