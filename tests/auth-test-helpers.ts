import { readFile } from "node:fs/promises";

import { createClient } from "@supabase/supabase-js";

import { createExampleExpenses } from "../data/expenses";
import type { Expense } from "../types/expense";

export const authStatePaths = {
  desktop: "test-results/.auth/desktop-user.json",
  mobile: "test-results/.auth/mobile-user.json",
} as const;
export const authUserMetadataPath = "test-results/.auth/user-metadata.json";

export interface TestUserMetadata {
  desktop: { email: string; userId: string };
  mobile: { email: string; userId: string };
}

export function getTestUserKey(projectName: string) {
  return projectName.startsWith("mobile") ? "mobile" : "desktop";
}

function requireEnvironmentVariable(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`缺少端到端测试环境变量：${name}`);
  }

  return value;
}

export function createAdminSupabaseClient() {
  return createClient(
    requireEnvironmentVariable("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnvironmentVariable("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    },
  );
}

function getLocalToday() {
  const now = new Date();
  const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return localTime.toISOString().slice(0, 10);
}

export async function readTestUserMetadata() {
  return JSON.parse(
    await readFile(authUserMetadataPath, "utf8"),
  ) as TestUserMetadata;
}

export async function resetTestExpenses(
  projectName: string,
  expenses: Expense[] = createExampleExpenses(getLocalToday()),
) {
  const metadata = await readTestUserMetadata();
  const user = metadata[getTestUserKey(projectName)];
  const admin = createAdminSupabaseClient();
  const { error: deleteError } = await admin
    .from("expenses")
    .delete()
    .eq("user_id", user.userId);

  if (deleteError) {
    throw new Error(`无法重置测试支出：${deleteError.message}`);
  }

  if (expenses.length > 0) {
    const rows = expenses.map(({ amountCents, category, date, note }) => ({
      amount_cents: amountCents,
      category,
      expense_date: date,
      note,
      user_id: user.userId,
    }));
    const { error: insertError } = await admin.from("expenses").insert(rows);
    if (insertError) {
      throw new Error(`无法写入测试支出：${insertError.message}`);
    }
  }

  return user;
}
