import { expect, test, type Page } from "@playwright/test";

import { EXPENSE_STORAGE_KEY } from "../lib/expense-storage";
import { resetTestExpenses } from "./auth-test-helpers";

const currencyFormatter = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY",
  minimumFractionDigits: 2,
});

async function setStoredValue(page: Page, value: string) {
  await page.addInitScript(
    ({ key, storedValue }) => localStorage.setItem(key, storedValue),
    { key: EXPENSE_STORAGE_KEY, storedValue: value },
  );
}

test.beforeEach(async ({}, testInfo) => {
  await resetTestExpenses(testInfo.project.name);
});

test("首次进入时展示示例支出和正确汇总", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "支出明细", level: 1 })).toBeVisible();

  const expenseList = page.getByRole("list", { name: "支出列表" });
  await expect(expenseList.getByRole("listitem")).toHaveCount(6);
  await expect(expenseList.getByText("梧桐小馆 · 工作日午餐")).toBeVisible();

  const monthlySummary = page.getByRole("region", { name: "本月总支出" });
  await expect(monthlySummary.getByText("¥551.50", { exact: true })).toBeVisible();
  await expect(monthlySummary.getByText("6 笔支出", { exact: true })).toBeVisible();

  const categoryList = page.getByRole("list", { name: "本月分类支出汇总" });
  await expect(categoryList.getByRole("listitem")).toHaveCount(6);
});

test("可以添加支出并在刷新后保留", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "添加支出", exact: true }).click();

  await expect(page.getByLabel("日期")).not.toHaveValue("");
  await page.getByLabel("金额").fill("12.34");
  await page.getByLabel("类别").selectOption("餐饮");
  await page.getByLabel("备注 可选").fill("晚餐");
  await page.getByRole("button", { name: "保存支出" }).click();

  await expect(page.getByRole("status")).toContainText("支出已添加");
  const expenseList = page.getByRole("list", { name: "支出列表" });
  await expect(expenseList.getByRole("listitem")).toHaveCount(7);
  await expect(expenseList.getByText("晚餐", { exact: true })).toBeVisible();

  const monthlySummary = page.getByRole("region", { name: "本月总支出" });
  await expect(monthlySummary.getByText("¥563.84", { exact: true })).toBeVisible();

  const foodSummary = page
    .getByRole("list", { name: "本月分类支出汇总" })
    .getByRole("listitem", { name: /^餐饮：/ });
  await expect(foodSummary.getByText("¥54.34", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("list", { name: "支出列表" }).getByText("晚餐")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥563.84", {
      exact: true,
    }),
  ).toBeVisible();
});

test("可以编辑支出并立即更新汇总和本地数据", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "编辑支出：梧桐小馆 · 工作日午餐" })
    .click();

  await expect(page.getByRole("heading", { name: "编辑支出" })).toBeVisible();
  await expect(page.getByLabel("金额")).toHaveValue("42");
  await expect(page.getByLabel("类别")).toHaveValue("餐饮");
  await expect(page.getByLabel("日期")).not.toHaveValue("");
  await expect(page.getByLabel("备注 可选")).toHaveValue("梧桐小馆 · 工作日午餐");

  await page.getByLabel("金额").fill("50.00");
  await page.getByLabel("类别").selectOption("购物");
  await page.getByLabel("备注 可选").fill("更新后的午餐");
  await page.getByRole("button", { name: "保存修改" }).click();

  await expect(page.getByRole("status")).toContainText("支出已更新");
  await expect(page.getByRole("list", { name: "支出列表" }).getByText("更新后的午餐")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥559.50", { exact: true }),
  ).toBeVisible();

  const categoryList = page.getByRole("list", { name: "本月分类支出汇总" });
  await expect(
    categoryList.getByRole("listitem", { name: /^购物：/ }).getByText("¥236.50"),
  ).toBeVisible();
  await expect(categoryList.getByRole("listitem", { name: /^餐饮：/ })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("button", { name: "编辑支出：更新后的午餐" })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥559.50", { exact: true }),
  ).toBeVisible();
});

test("删除支出需要确认并在确认后持久化", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "编辑支出：梧桐小馆 · 工作日午餐" })
    .click();

  const deleteButton = page.getByRole("button", { name: "删除支出" });
  page.once("dialog", async (dialog) => {
    expect(dialog.type()).toBe("confirm");
    expect(dialog.message()).toContain("梧桐小馆 · 工作日午餐");
    expect(dialog.message()).toContain("10 秒内撤销");
    await dialog.dismiss();
  });
  await deleteButton.click();

  await expect(page.getByRole("heading", { name: "编辑支出" })).toBeVisible();
  await expect(page.getByRole("list", { name: "支出列表" }).getByRole("listitem")).toHaveCount(
    6,
  );
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥551.50", { exact: true }),
  ).toBeVisible();

  page.once("dialog", async (dialog) => {
    await dialog.accept();
  });
  await deleteButton.click();

  await expect(page.getByRole("status")).toContainText("支出已删除");
  await expect(page.getByRole("button", { name: "撤销删除" })).toBeVisible();
  const expenseList = page.getByRole("list", { name: "支出列表" });
  await expect(expenseList.getByRole("listitem")).toHaveCount(5);
  await expect(
    page.getByRole("button", { name: "编辑支出：梧桐小馆 · 工作日午餐" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥509.50", { exact: true }),
  ).toBeVisible();

  const categoryList = page.getByRole("list", { name: "本月分类支出汇总" });
  await expect(categoryList.getByRole("listitem")).toHaveCount(5);
  await expect(categoryList.getByRole("listitem", { name: /^餐饮：/ })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("list", { name: "支出列表" }).getByRole("listitem")).toHaveCount(
    5,
  );
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥509.50", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "撤销删除" })).toHaveCount(0);
});

test("删除支出后可以撤销并恢复本地数据和汇总", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "编辑支出：梧桐小馆 · 工作日午餐" })
    .click();

  page.once("dialog", async (dialog) => {
    await dialog.accept();
  });
  await page.getByRole("button", { name: "删除支出" }).click();

  await page.getByRole("button", { name: "撤销删除" }).click();

  await expect(page.getByRole("status")).toContainText("已恢复刚刚删除的支出");
  await expect(page.getByRole("list", { name: "支出列表" }).getByRole("listitem")).toHaveCount(
    6,
  );
  await expect(
    page.getByRole("button", { name: "编辑支出：梧桐小馆 · 工作日午餐" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥551.50", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("list", { name: "本月分类支出汇总" }).getByRole("listitem", {
      name: /^餐饮：/,
    }),
  ).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole("button", { name: "编辑支出：梧桐小馆 · 工作日午餐" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥551.50", { exact: true }),
  ).toBeVisible();
});

test("多个标签页会实时同步云端添加、编辑和删除", async ({ page }) => {
  await page.goto("/");
  const secondPage = await page.context().newPage();
  await secondPage.goto("/");

  await page.getByRole("button", { name: "添加支出", exact: true }).click();
  await page.getByLabel("金额").fill("15.25");
  await page.getByLabel("类别").selectOption("餐饮");
  await page.getByLabel("备注 可选").fill("跨标签页晚餐");
  await page.getByRole("button", { name: "保存支出" }).click();

  await expect(secondPage.getByRole("status")).toContainText("已同步另一个标签页中的云端更改");
  await expect(
    secondPage.getByRole("button", { name: "编辑支出：跨标签页晚餐" }),
  ).toBeVisible();
  await expect(
    secondPage
      .getByRole("region", { name: "本月总支出" })
      .getByText("¥566.75", { exact: true }),
  ).toBeVisible();

  await secondPage.getByRole("button", { name: "编辑支出：跨标签页晚餐" }).click();
  await secondPage.getByLabel("金额").fill("20.00");
  await secondPage.getByLabel("类别").selectOption("其他");
  await secondPage.getByLabel("备注 可选").fill("跨标签页晚餐（已编辑）");
  await secondPage.getByRole("button", { name: "保存修改" }).click();

  await expect(
    page.getByRole("button", { name: "编辑支出：跨标签页晚餐（已编辑）" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥571.50", { exact: true }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "编辑支出：跨标签页晚餐（已编辑）" })
    .click();
  page.once("dialog", async (dialog) => {
    await dialog.accept();
  });
  await page.getByRole("button", { name: "删除支出" }).click();

  await expect(
    secondPage.getByRole("button", { name: "编辑支出：跨标签页晚餐（已编辑）" }),
  ).toHaveCount(0);
  await expect(
    secondPage
      .getByRole("region", { name: "本月总支出" })
      .getByText("¥551.50", { exact: true }),
  ).toBeVisible();

  await expect(
    secondPage.getByRole("list", { name: "支出列表" }).getByRole("listitem"),
  ).toHaveCount(6);
});

test("未保存内容在取消或切换表单前需要确认", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "添加支出", exact: true }).click();
  await page.getByLabel("金额").fill("12.34");

  const cancelButton = page.getByRole("button", { name: "取消" }).first();
  page.once("dialog", async (dialog) => {
    expect(dialog.type()).toBe("confirm");
    expect(dialog.message()).toContain("未保存的内容");
    await dialog.dismiss();
  });
  await cancelButton.click();

  await expect(page.getByRole("heading", { name: "添加支出" })).toBeVisible();
  await expect(page.getByLabel("金额")).toHaveValue("12.34");

  page.once("dialog", async (dialog) => {
    await dialog.accept();
  });
  await cancelButton.click();
  await expect(page.getByRole("heading", { name: "添加支出" })).toHaveCount(0);

  await page
    .getByRole("button", { name: "编辑支出：梧桐小馆 · 工作日午餐" })
    .click();
  await page.getByLabel("备注 可选").fill("尚未保存的午餐");

  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toContain("确定放弃并离开");
    await dialog.dismiss();
  });
  await page.getByRole("button", { name: "编辑支出：上海地铁 · 日常通勤" }).click();
  await expect(page.getByLabel("备注 可选")).toHaveValue("尚未保存的午餐");

  page.once("dialog", async (dialog) => {
    await dialog.accept();
  });
  await page.getByRole("button", { name: "编辑支出：上海地铁 · 日常通勤" }).click();
  await expect(page.getByLabel("备注 可选")).toHaveValue("上海地铁 · 日常通勤");
});

test("页面只在表单存在未保存内容时阻止离开", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "添加支出", exact: true }).click();

  const untouchedFormPreventsLeaving = await page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    return !window.dispatchEvent(event);
  });
  expect(untouchedFormPreventsLeaving).toBe(false);

  await page.getByLabel("备注 可选").fill("尚未保存");
  const dirtyFormPreventsLeaving = await page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    return !window.dispatchEvent(event);
  });
  expect(dirtyFormPreventsLeaving).toBe(true);

  page.once("dialog", async (dialog) => {
    await dialog.accept();
  });
  await page.getByRole("button", { name: "取消" }).first().click();

  const closedFormPreventsLeaving = await page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    return !window.dispatchEvent(event);
  });
  expect(closedFormPreventsLeaving).toBe(false);
});

test("无效金额、未选类别和空日期不能提交", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "添加支出", exact: true }).click();

  const submitButton = page.getByRole("button", { name: "保存支出" });
  await submitButton.click();
  await expect(page.getByText("请输入金额", { exact: true })).toBeVisible();
  await expect(page.locator("#expense-category-error")).toHaveText("请选择类别");

  await page.getByLabel("类别").selectOption("餐饮");
  const amountInput = page.getByLabel("金额");
  const invalidAmounts = ["0", "-1", "abc", "1.234"];

  for (const invalidAmount of invalidAmounts) {
    await amountInput.fill(invalidAmount);
    await submitButton.click();
    await expect(page.locator("#expense-amount-error")).toBeVisible();
  }

  await amountInput.fill("10.00");
  await page.getByLabel("日期").fill("");
  await submitButton.click();
  await expect(page.getByText("请选择日期", { exact: true })).toBeVisible();

  await expect(page.getByRole("list", { name: "支出列表" }).getByRole("listitem")).toHaveCount(
    6,
  );
});

test("云端没有记录时显示空状态", async ({ page }, testInfo) => {
  await resetTestExpenses(testInfo.project.name, []);
  await setStoredValue(page, JSON.stringify({ version: 1, expenses: [] }));
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "还没有支出记录" })).toBeVisible();
  await expect(page.getByRole("button", { name: "添加第一笔支出" })).toBeVisible();
  await expect(page.getByText("本月暂无分类数据")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥0.00", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("共 0 笔", { exact: true })).toBeVisible();
});

test("损坏的本地 JSON 不会影响云端数据或被覆盖", async ({ page }) => {
  const brokenValue = "{not-valid-json";
  await setStoredValue(page, brokenValue);
  await page.goto("/");

  await expect(page.getByRole("note")).toContainText("无法读取的旧本地数据");
  await expect(page.getByRole("heading", { name: "支出明细" })).toBeVisible();
  await expect(page.getByRole("list", { name: "支出列表" }).getByRole("listitem")).toHaveCount(
    6,
  );
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), EXPENSE_STORAGE_KEY))
    .toBe(brokenValue);
});

test("旧版本地数据可以导入云端，刷新后不重复提示且源数据保留", async ({ page }) => {
  const legacyValue = JSON.stringify([
    {
      id: "legacy-001",
      amount: 20,
      category: "餐饮",
      date: "2026-07-14",
      description: "午餐",
      merchant: "老店",
    },
  ]);
  await setStoredValue(page, legacyValue);

  await page.goto("/");

  await expect(page.getByRole("note")).toContainText("1 笔可导入的本地支出");
  page.once("dialog", async (dialog) => {
    expect(dialog.type()).toBe("confirm");
    expect(dialog.message()).toContain("原 localStorage 数据会继续保留");
    await dialog.accept();
  });
  await page.getByRole("button", { name: "导入到云端" }).click();

  await expect(page.getByRole("status")).toContainText("已将 1 笔本地支出导入云端");
  await expect(page.getByRole("list", { name: "支出列表" }).getByText("午餐 · 老店")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥571.50", { exact: true }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), EXPENSE_STORAGE_KEY))
    .toBe(legacyValue);

  await page.reload();
  await expect(page.getByRole("button", { name: "导入到云端" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "支出列表" }).getByText("午餐 · 老店")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "本月总支出" }).getByText("¥571.50", { exact: true }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), EXPENSE_STORAGE_KEY))
    .toBe(legacyValue);
});

test("部分损坏的本地数据只导入可识别记录", async ({ page }) => {
  const mixedValue = JSON.stringify({
    version: 1,
    expenses: [
      { id: "valid-001", amount: 30, category: "交通", date: "2026-07-14", note: "公交卡" },
      { id: "broken-001", amount: -5, category: "错误类别", date: "not-a-date" },
    ],
  });
  await setStoredValue(page, mixedValue);

  await page.goto("/");

  await expect(page.getByRole("note")).toContainText("1 笔可导入的本地支出");
  await expect(page.getByRole("note")).toContainText("损坏记录会被跳过");
  page.once("dialog", async (dialog) => dialog.accept());
  await page.getByRole("button", { name: "导入到云端" }).click();

  await expect(page.getByRole("status")).toContainText("已将 1 笔本地支出导入云端");
  const expenseList = page.getByRole("list", { name: "支出列表" });
  await expect(expenseList.getByRole("listitem")).toHaveCount(7);
  await expect(expenseList.getByText("公交卡")).toBeVisible();
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), EXPENSE_STORAGE_KEY))
    .toBe(mixedValue);
});

test("本地数据导入失败时不更新云端列表且可以重试", async ({ page }) => {
  const localValue = JSON.stringify({
    version: 1,
    expenses: [
      {
        id: "local-import-failure",
        amount: 18.5,
        category: "餐饮",
        date: "2026-07-14",
        note: "待重试早餐",
      },
    ],
  });
  await setStoredValue(page, localValue);
  await page.route("**/rest/v1/expenses**", async (route) => {
    if (route.request().method() === "POST") {
      await route.abort();
      return;
    }
    await route.continue();
  });
  await page.goto("/");

  page.once("dialog", async (dialog) => dialog.accept());
  await page.getByRole("button", { name: "导入到云端" }).click();

  await expect(page.getByRole("status")).toContainText("本地支出导入失败");
  await expect(page.getByRole("button", { name: "导入到云端" })).toBeVisible();
  await expect(page.getByRole("list", { name: "支出列表" }).getByRole("listitem")).toHaveCount(
    6,
  );
  await expect(page.getByText("待重试早餐")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), EXPENSE_STORAGE_KEY))
    .toBe(localValue);
});

test("云端首次载入失败时显示错误并支持重试", async ({ page }) => {
  let failNextLoad = true;
  await page.route("**/rest/v1/expenses**", async (route) => {
    if (failNextLoad && route.request().method() === "GET") {
      await route.fulfill({
        body: JSON.stringify({
          code: "XX000",
          details: null,
          hint: null,
          message: "temporary failure",
        }),
        contentType: "application/json",
        status: 400,
      });
      return;
    }
    await route.continue();
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "支出载入失败" })).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "支出载入失败" }),
  ).toContainText("检查网络后重试");

  failNextLoad = false;
  await page.getByRole("button", { name: "重新载入" }).click();
  await expect(page.getByRole("list", { name: "支出列表" }).getByRole("listitem")).toHaveCount(6);
});

test("云端保存失败时保留表单且不会假装成功", async ({ page }) => {
  await page.goto("/");
  await page.route("**/rest/v1/expenses**", async (route) => {
    if (route.request().method() === "POST") {
      await route.abort();
      return;
    }
    await route.continue();
  });

  await page.getByRole("button", { name: "添加支出", exact: true }).click();
  await page.getByLabel("金额").fill("12.34");
  await page.getByLabel("类别").selectOption("餐饮");
  await page.getByLabel("备注 可选").fill("不会保存的记录");
  await page.getByRole("button", { name: "保存支出" }).click();

  await expect(page.getByRole("status")).toContainText("保存失败");
  await expect(page.getByRole("heading", { name: "添加支出" })).toBeVisible();
  await expect(page.getByRole("list", { name: "支出列表" }).getByRole("listitem")).toHaveCount(6);
});

test("页面在当前视口内没有横向溢出", async ({ page }) => {
  await page.goto("/");

  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );

  expect(hasHorizontalOverflow).toBe(false);
  await expect(page.getByRole("button", { name: "添加支出", exact: true })).toBeVisible();
});

test("示例金额合计与预期一致", () => {
  expect(currencyFormatter.format(551.5)).toBe("¥551.50");
});
