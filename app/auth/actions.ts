"use server";

import { redirect } from "next/navigation";

import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function logout() {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut({ scope: "local" });

  const searchParams = new URLSearchParams({ message: "已安全退出当前账号。" });
  redirect(`/login?${searchParams.toString()}`);
}

