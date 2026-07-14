import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { expect, test as setup } from "@playwright/test";

import { createExampleExpenses } from "../data/expenses";
import {
  authStatePaths,
  authUserMetadataPath,
  createAdminSupabaseClient,
  type TestUserMetadata,
} from "./auth-test-helpers";

function getLocalToday() {
  const now = new Date();
  const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return localTime.toISOString().slice(0, 10);
}

setup("创建并登录桌面和手机支出测试账号", async ({ page }) => {
  const admin = createAdminSupabaseClient();
  const password = randomBytes(24).toString("base64url");
  const createdUserIds: string[] = [];
  const metadata = {} as TestUserMetadata;

  try {
    await mkdir(dirname(authUserMetadataPath), { recursive: true });

    for (const userKey of ["desktop", "mobile"] as const) {
      const suffix = randomBytes(8).toString("hex");
      const email = `expense-${userKey}-e2e-${suffix}@example.invalid`;
      const { data, error } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        password,
      });

      if (error || !data.user) {
        throw new Error(`无法创建端到端测试账号：${error?.message ?? "未知错误"}`);
      }

      createdUserIds.push(data.user.id);
      metadata[userKey] = { email, userId: data.user.id };

      const exampleExpenses = createExampleExpenses(getLocalToday()).map(
        ({ amountCents, category, date, note }) => ({
          amount_cents: amountCents,
          category,
          expense_date: date,
          note,
          user_id: data.user.id,
        }),
      );
      const { error: seedError } = await admin.from("expenses").insert(exampleExpenses);
      if (seedError) {
        throw new Error(`无法写入测试支出：${seedError.message}`);
      }

      await page.context().clearCookies();
      await page.goto("/login");
      await page.getByLabel("登录邮箱").fill(email);
      await page.getByLabel("登录密码").fill(password);
      await page.getByRole("button", { name: "登录并进入" }).click();

      await expect(page).toHaveURL("/");
      await expect(page.getByText(email, { exact: true })).toBeVisible();
      await page.context().storageState({ path: authStatePaths[userKey] });
    }

    await writeFile(authUserMetadataPath, JSON.stringify(metadata), "utf8");
  } catch (setupError) {
    await Promise.all(
      createdUserIds.map((userId) => admin.auth.admin.deleteUser(userId)),
    );
    throw setupError;
  }
});
