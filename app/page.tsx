"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { ExpenseForm } from "@/components/expense-form";
import { createExampleExpenses } from "@/data/expenses";
import {
  EXPENSE_STORAGE_KEY,
  readExpenseStorage,
  writeExpenseStorage,
} from "@/lib/expense-storage";
import {
  expenseCategories,
  type CategorySummary,
  type Expense,
  type ExpenseCategory,
  type ExpenseInput,
} from "@/types/expense";

const currencyFormatter = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY",
  minimumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const monthFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "long",
  timeZone: "UTC",
});

const categoryClassNames: Record<ExpenseCategory, string> = {
  餐饮: "category-food",
  交通: "category-transport",
  购物: "category-shopping",
  居住: "category-housing",
  娱乐: "category-entertainment",
  其他: "category-other",
};

interface Feedback {
  message: string;
  tone: "success" | "warning";
  kind?: "deleted";
}

type FormState =
  | { mode: "add" }
  | { mode: "edit"; expense: Expense };

const undoDeleteDurationMs = 10_000;

function dateFromIso(date: string) {
  return new Date(`${date}T00:00:00Z`);
}

function getLocalToday() {
  const now = new Date();
  const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return localTime.toISOString().slice(0, 10);
}

function sortExpenses(expenses: Expense[]) {
  return [...expenses].sort(
    (first, second) =>
      second.date.localeCompare(first.date) || second.id.localeCompare(first.id),
  );
}

function createExpenseId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `expense-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function Home() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [currentDate, setCurrentDate] = useState("");
  const [storageReady, setStorageReady] = useState(false);
  const [formState, setFormState] = useState<FormState | null>(null);
  const [isFormDirty, setIsFormDirty] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [deletedExpense, setDeletedExpense] = useState<Expense | null>(null);
  const skipNextStorageWriteRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const today = getLocalToday();
    const storageResult = readExpenseStorage(window.localStorage);
    let loadedExpenses: Expense[];
    let loadFeedback: Feedback | null = null;

    if (storageResult.kind === "loaded") {
      loadedExpenses = storageResult.expenses;
      if (storageResult.recovered) {
        loadFeedback = {
          tone: "warning",
          message: "部分本地记录无法读取，已安全忽略损坏内容。",
        };
      } else if (storageResult.migrated) {
        loadFeedback = {
          tone: "success",
          message: "旧版本地数据已升级，可以继续使用。",
        };
      }
    } else {
      loadedExpenses = createExampleExpenses(today);
      if (storageResult.kind === "invalid") {
        loadFeedback = {
          tone: "warning",
          message: "本地数据无法读取，已恢复为示例数据。",
        };
      } else if (storageResult.kind === "unavailable") {
        loadFeedback = {
          tone: "warning",
          message: "浏览器本地存储暂不可用，本次修改可能无法在刷新后保留。",
        };
      }
    }

    queueMicrotask(() => {
      if (cancelled) {
        return;
      }

      setCurrentDate(today);
      setExpenses(sortExpenses(loadedExpenses));
      setFeedback(loadFeedback);
      setStorageReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!storageReady) {
      return;
    }

    if (skipNextStorageWriteRef.current) {
      skipNextStorageWriteRef.current = false;
      return;
    }

    const saved = writeExpenseStorage(window.localStorage, expenses);
    if (!saved) {
      queueMicrotask(() => {
        setFeedback({
          tone: "warning",
          message: "支出已保留在当前页面，但写入浏览器本地存储失败。",
        });
      });
    }
  }, [expenses, storageReady]);

  useEffect(() => {
    if (!storageReady) {
      return;
    }

    function handleStorageChange(event: StorageEvent) {
      if (
        (event.key !== EXPENSE_STORAGE_KEY && event.key !== null) ||
        (event.storageArea && event.storageArea !== window.localStorage)
      ) {
        return;
      }

      setDeletedExpense(null);

      if (event.key === null || event.newValue === null || event.newValue.trim() === "") {
        skipNextStorageWriteRef.current = false;
        setExpenses([]);
        setFeedback({
          tone: "warning",
          message: "另一个标签页已清除本地支出数据。",
        });
        return;
      }

      const storageResult = readExpenseStorage(window.localStorage);
      if (storageResult.kind !== "loaded") {
        setFeedback({
          tone: "warning",
          message: "另一个标签页写入的数据无法读取，已保留当前页面内容。",
        });
        return;
      }

      skipNextStorageWriteRef.current =
        !storageResult.migrated && !storageResult.recovered;
      setExpenses(sortExpenses(storageResult.expenses));

      if (storageResult.recovered) {
        setFeedback({
          tone: "warning",
          message: "已同步另一个标签页的数据，并安全忽略其中的损坏记录。",
        });
      } else if (storageResult.migrated) {
        setFeedback({
          tone: "success",
          message: "已同步并升级另一个标签页中的旧版数据。",
        });
      } else {
        setFeedback({
          tone: "success",
          message: "已同步另一个标签页中的更改。",
        });
      }
    }

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [storageReady]);

  useEffect(() => {
    if (!deletedExpense) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setDeletedExpense(null);
      setFeedback((currentFeedback) =>
        currentFeedback?.kind === "deleted"
          ? {
              tone: "success",
              message: "支出已删除并从此浏览器中移除。",
            }
          : currentFeedback,
      );
    }, undoDeleteDurationMs);

    return () => window.clearTimeout(timeoutId);
  }, [deletedExpense]);

  useEffect(() => {
    if (!isFormDirty) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isFormDirty]);

  const currentMonthExpenses = useMemo(() => {
    const currentMonth = currentDate.slice(0, 7);
    return expenses.filter((expense) => expense.date.slice(0, 7) === currentMonth);
  }, [currentDate, expenses]);

  const monthlyTotalCents = useMemo(
    () =>
      currentMonthExpenses.reduce(
        (total, expense) => total + Math.round(expense.amount * 100),
        0,
      ),
    [currentMonthExpenses],
  );

  const categorySummaries = useMemo<CategorySummary[]>(() => {
    const categoryTotalsInCents = currentMonthExpenses.reduce<
      Record<ExpenseCategory, number>
    >(
      (totals, expense) => ({
        ...totals,
        [expense.category]:
          totals[expense.category] + Math.round(expense.amount * 100),
      }),
      {
        餐饮: 0,
        交通: 0,
        购物: 0,
        居住: 0,
        娱乐: 0,
        其他: 0,
      },
    );

    return expenseCategories
      .filter((category) => categoryTotalsInCents[category] > 0)
      .map((category) => ({
        category,
        amount: categoryTotalsInCents[category] / 100,
        percentage:
          monthlyTotalCents === 0
            ? 0
            : (categoryTotalsInCents[category] / monthlyTotalCents) * 100,
      }))
      .sort((first, second) => second.amount - first.amount);
  }, [currentMonthExpenses, monthlyTotalCents]);

  function canLeaveCurrentForm() {
    return (
      !isFormDirty ||
      window.confirm("当前表单有未保存的内容，确定放弃并离开吗？")
    );
  }

  function openAddForm() {
    if (formState?.mode === "add") {
      window.scrollTo({ top: 0 });
      return;
    }

    if (!canLeaveCurrentForm()) {
      return;
    }

    setIsFormDirty(false);
    setDeletedExpense(null);
    setFeedback(null);
    setFormState({ mode: "add" });
  }

  function openEditForm(expense: Expense) {
    if (formState?.mode === "edit" && formState.expense.id === expense.id) {
      window.scrollTo({ top: 0 });
      return;
    }

    if (!canLeaveCurrentForm()) {
      return;
    }

    setIsFormDirty(false);
    setDeletedExpense(null);
    setFeedback(null);
    setFormState({ mode: "edit", expense });
    window.scrollTo({ top: 0 });
  }

  function handleSaveExpense(expenseInput: ExpenseInput) {
    setIsFormDirty(false);
    setDeletedExpense(null);

    if (formState?.mode === "edit") {
      if (!expenses.some((expense) => expense.id === formState.expense.id)) {
        setFormState(null);
        setFeedback({
          tone: "warning",
          message: "这笔支出已在另一个标签页中删除，无法保存修改。",
        });
        return;
      }

      const updatedExpense: Expense = {
        ...expenseInput,
        id: formState.expense.id,
      };

      setExpenses((currentExpenses) =>
        sortExpenses(
          currentExpenses.map((expense) =>
            expense.id === updatedExpense.id ? updatedExpense : expense,
          ),
        ),
      );
      setFormState(null);
      setFeedback({ tone: "success", message: "支出已更新并保存在此浏览器中。" });
      return;
    }

    const newExpense: Expense = { ...expenseInput, id: createExpenseId() };
    setExpenses((currentExpenses) => sortExpenses([...currentExpenses, newExpense]));
    setFormState(null);
    setFeedback({ tone: "success", message: "支出已添加并保存在此浏览器中。" });
  }

  function handleCancelForm() {
    if (!canLeaveCurrentForm()) {
      return;
    }

    setIsFormDirty(false);
    setFormState(null);
  }

  function handleDeleteExpense() {
    if (formState?.mode !== "edit") {
      return;
    }

    const expenseToDelete = formState.expense;
    const confirmed = window.confirm(
      `确定删除“${expenseToDelete.note || "无备注支出"}”吗？删除后可在 10 秒内撤销。`,
    );

    if (!confirmed) {
      return;
    }

    setExpenses((currentExpenses) =>
      currentExpenses.filter((expense) => expense.id !== expenseToDelete.id),
    );
    setIsFormDirty(false);
    setDeletedExpense(expenseToDelete);
    setFormState(null);
    setFeedback({
      kind: "deleted",
      tone: "success",
      message: "支出已删除，10 秒内可以撤销。",
    });
  }

  function handleUndoDelete() {
    if (!deletedExpense) {
      return;
    }

    setExpenses((currentExpenses) =>
      currentExpenses.some((expense) => expense.id === deletedExpense.id)
        ? currentExpenses
        : sortExpenses([...currentExpenses, deletedExpense]),
    );
    setDeletedExpense(null);
    setFeedback({ tone: "success", message: "已恢复刚刚删除的支出。" });
  }

  const currentMonthLabel = storageReady
    ? monthFormatter.format(dateFromIso(currentDate))
    : "正在载入";

  return (
    <main className="page-shell" aria-labelledby="page-title">
      <section className="tracker-panel">
        <header className="page-header">
          <div>
            <p className="eyebrow">PERSONAL SPENDING</p>
            <h1 id="page-title">支出明细</h1>
            <p className="page-description">每一笔花费，都清楚有迹可循。</p>
          </div>
          <div className="page-actions">
            <p className="month-label" aria-label={`当前账单月份：${currentMonthLabel}`}>
              <span aria-hidden="true" className="month-dot" />
              {currentMonthLabel}
            </p>
            {storageReady ? (
              <button className="button-primary add-expense-button" type="button" onClick={openAddForm}>
                添加支出
              </button>
            ) : null}
          </div>
        </header>

        {!storageReady ? (
          <section className="loading-state" aria-live="polite">
            正在载入支出记录…
          </section>
        ) : (
          <>
            {feedback ? (
              <div className={`feedback-banner feedback-${feedback.tone}`} role="status">
                <span>{feedback.message}</span>
                {feedback.kind === "deleted" && deletedExpense ? (
                  <button className="feedback-action" type="button" onClick={handleUndoDelete}>
                    撤销删除
                  </button>
                ) : null}
              </div>
            ) : null}

            {formState ? (
              <ExpenseForm
                defaultDate={currentDate}
                initialExpense={formState.mode === "edit" ? formState.expense : undefined}
                key={formState.mode === "edit" ? formState.expense.id : "add"}
                onCancel={handleCancelForm}
                onDelete={formState.mode === "edit" ? handleDeleteExpense : undefined}
                onDirtyChange={setIsFormDirty}
                onSubmit={handleSaveExpense}
              />
            ) : null}

            <section className="monthly-summary" aria-labelledby="monthly-total-title">
              <div className="summary-content">
                <h2 id="monthly-total-title">本月总支出</h2>
                <p className="monthly-total">
                  {currencyFormatter.format(monthlyTotalCents / 100)}
                </p>
              </div>
              <p className="summary-meta">
                <span>{currentMonthExpenses.length} 笔支出</span>
                <span aria-hidden="true">·</span>
                <span>截至 {dateFormatter.format(dateFromIso(currentDate))}</span>
              </p>
            </section>

            <section
              className="category-summary-section"
              aria-labelledby="category-summary-title"
            >
              <div className="category-summary-heading">
                <div>
                  <p className="section-kicker">支出去向</p>
                  <h2 id="category-summary-title">分类汇总</h2>
                </div>
                <p className="record-count">{categorySummaries.length} 个类别</p>
              </div>

              {categorySummaries.length === 0 ? (
                <p className="category-empty-state">本月暂无分类数据</p>
              ) : (
                <ul className="category-summary-list" aria-label="本月分类支出汇总">
                  {categorySummaries.map((summary) => {
                    const formattedPercentage = `${summary.percentage.toFixed(1)}%`;

                    return (
                      <li
                        aria-label={`${summary.category}：${currencyFormatter.format(summary.amount)}，占本月 ${formattedPercentage}`}
                        className={`category-summary-card ${categoryClassNames[summary.category]}`}
                        key={summary.category}
                      >
                        <div className="category-summary-name">
                          <span aria-hidden="true" className="category-marker" />
                          <h3>{summary.category}</h3>
                        </div>
                        <p className="category-summary-amount">
                          {currencyFormatter.format(summary.amount)}
                        </p>
                        <div className="category-share">
                          <span>占本月支出</span>
                          <span>{formattedPercentage}</span>
                        </div>
                        <div className="category-progress" aria-hidden="true">
                          <span style={{ width: `${summary.percentage}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="expense-section" aria-labelledby="expense-list-title">
              <div className="section-heading">
                <div>
                  <p className="section-kicker">全部记录</p>
                  <h2 id="expense-list-title">最近支出</h2>
                </div>
                <p className="record-count">共 {expenses.length} 笔</p>
              </div>

              {expenses.length === 0 ? (
                <div className="empty-state">
                  <h3>还没有支出记录</h3>
                  <p>添加第一笔支出，开始了解自己的花费去向。</p>
                  <button className="button-primary" type="button" onClick={openAddForm}>
                    添加第一笔支出
                  </button>
                </div>
              ) : (
                <>
                  <div className="expense-list-header" aria-hidden="true">
                    <span>日期</span>
                    <span>备注</span>
                    <span>类别</span>
                    <span className="amount-column">金额</span>
                  </div>

                  <ul className="expense-list" aria-label="支出列表">
                    {expenses.map((expense) => (
                      <li className="expense-row-item" key={expense.id}>
                        <button
                          aria-label={`编辑支出：${expense.note || expense.category}`}
                          className="expense-row"
                          onClick={() => openEditForm(expense)}
                          type="button"
                        >
                          <time className="expense-date" dateTime={expense.date}>
                            {dateFormatter.format(dateFromIso(expense.date))}
                          </time>
                          <div className="expense-details">
                            <p className="expense-description">{expense.note || "无备注"}</p>
                          </div>
                          <span
                            className={`category-badge ${categoryClassNames[expense.category]}`}
                          >
                            {expense.category}
                          </span>
                          <span className="expense-amount">
                            {currencyFormatter.format(expense.amount)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </>
        )}
      </section>
    </main>
  );
}
