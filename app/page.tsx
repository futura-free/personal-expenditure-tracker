import { redirect } from "next/navigation";

import { ExpenseTracker } from "@/components/expense-tracker";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims || typeof data.claims.sub !== "string") {
    redirect("/login");
  }

  const userEmail =
    typeof data.claims.email === "string" ? data.claims.email : "已登录账号";

  return <ExpenseTracker userEmail={userEmail} userId={data.claims.sub} />;
}
