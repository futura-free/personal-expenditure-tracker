import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/types/database";

function getPublicSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error("缺少 Supabase 公开环境变量，请检查 .env.local 配置。");
  }

  return { publishableKey, url };
}

export function createBrowserSupabaseClient() {
  const { publishableKey, url } = getPublicSupabaseConfig();
  return createBrowserClient<Database>(url, publishableKey);
}
