import { randomBytes } from "node:crypto";

import { expect, test } from "@playwright/test";

import { createAdminSupabaseClient } from "./auth-test-helpers";

test.use({ storageState: { cookies: [], origins: [] } });

test("未登录访问支出页面会跳转到登录页", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("heading", { name: "登录", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "支出明细" })).toHaveCount(0);
});

test("注册、刷新保持登录、退出和重新登录形成完整闭环", async ({ page }) => {
  const suffix = randomBytes(8).toString("hex");
  const email = `signup-e2e-${suffix}@example.invalid`;
  const password = randomBytes(24).toString("base64url");
  const admin = createAdminSupabaseClient();

  try {
    await page.goto("/login");
    await page.getByLabel("注册邮箱").fill(email);
    await page.getByLabel("注册密码").fill(password);
    await page.getByRole("button", { name: "创建账号" }).click();

    await expect(page).toHaveURL("/");
    await expect(page.getByText(email, { exact: true })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { name: "支出明细" })).toBeVisible();

    await page.getByRole("button", { name: "退出", exact: true }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("status")).toContainText("已安全退出当前账号");

    await page.getByLabel("登录邮箱").fill(email);
    await page.getByLabel("登录密码").fill(password);
    await page.getByRole("button", { name: "登录并进入" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByText(email, { exact: true })).toBeVisible();
  } finally {
    const { data, error } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (!error) {
      const user = data.users.find((candidate) => candidate.email === email);
      if (user) {
        await admin.auth.admin.deleteUser(user.id);
      }
    }
  }
});

test("错误登录信息会显示明确提示且不会进入支出页面", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("登录邮箱").fill("missing-user@example.invalid");
  await page.getByLabel("登录密码").fill("not-the-right-password");
  await page.getByRole("button", { name: "登录并进入" }).click();

  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("status")).toContainText("邮箱或密码错误");
  await expect(page.getByRole("heading", { name: "支出明细" })).toHaveCount(0);
});
