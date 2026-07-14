"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { logout } from "@/app/auth/actions";
import { ExpenseForm } from "@/components/expense-form";
import {
  createExpense as createExpenseRecord,
  createExpenses as createExpenseRecords,
  deleteExpense as deleteExpenseRecord,
  listExpenses,
  updateExpense as updateExpenseRecord,
} from "@/lib/expense-repository";
import {
  hasImportedExpenseStorage,
  markExpenseStorageImported,
  readExpenseStorage,
  type ExpenseStorageReadResult,
} from "@/lib/expense-storage";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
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
const expenseSyncChannelName = "personal-expenditure-tracker:cloud-sync";

type LoadStatus = "loading" | "ready" | "error";
type OperationStatus = "saving" | "deleting" | "restoring" | "importing";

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

function getLocalDataState(userId: string) {
  const storageResult = readExpenseStorage(window.localStorage);

  if (storageResult.kind === "loaded" && storageResult.expenses.length > 0) {
    if (
      hasImportedExpenseStorage(
        window.localStorage,
        userId,
        storageResult.sourceFingerprint,
      )
    ) {
      return null;
    }
  }

  return storageResult;
}

interface ExpenseTrackerProps {
  userEmail: string;
  userId: string;
}

export function ExpenseTracker({ userEmail, userId }: ExpenseTrackerProps) {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [currentDate, setCurrentDate] = useState("");
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [loadError, setLoadError] = useState("");
  const [localDataState, setLocalDataState] =
    useState<ExpenseStorageReadResult | null>(null);
  const [formState, setFormState] = useState<FormState | null>(null);
  const [isFormDirty, setIsFormDirty] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [deletedExpense, setDeletedExpense] = useState<Expense | null>(null);
  const [operationStatus, setOperationStatus] =
    useState<OperationStatus | null>(null);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);

  const loadCloudExpenses = useCallback(
    async (isBackgroundSync = false) => {
      if (!isBackgroundSync) {
        setLoadStatus("loading");
        setLoadError("");
      }

      try {
        const loadedExpenses = await listExpenses(supabase);
        setExpenses(sortExpenses(loadedExpenses));
        setLoadStatus("ready");

        if (isBackgroundSync) {
          setFeedback({
            tone: "success",
            message: "已同步另一个标签页中的云端更改。",
          });
        }
      } catch {
        if (isBackgroundSync) {
          setFeedback({
            tone: "warning",
            message: "另一个标签页更新了数据，但当前页面同步失败，请稍后重试。",
          });
          return;
        }

        setLoadStatus("error");
        setLoadError("暂时无法读取云端支出，请检查网络后重试。");
      }
    },
    [supabase],
  );

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      setCurrentDate(getLocalToday());
      setLocalDataState(getLocalDataState(userId));
      void loadCloudExpenses();
    });

    return () => {
      cancelled = true;
    };
  }, [loadCloudExpenses, userId]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") {
      return;
    }

    const channel = new BroadcastChannel(expenseSyncChannelName);
    syncChannelRef.current = channel;
    channel.addEventListener("message", () => {
      setDeletedExpense(null);
      void loadCloudExpenses(true);
    });

    return () => {
      channel.close();
      syncChannelRef.current = null;
    };
  }, [loadCloudExpenses]);

  useEffect(() => {
    if (
      formState?.mode !== "edit" ||
      loadStatus !== "ready" ||
      expenses.some((expense) => expense.id === formState.expense.id)
    ) {
      return;
    }

    queueMicrotask(() => {
      setIsFormDirty(false);
      setFormState(null);
      setFeedback({
        tone: "warning",
        message: "这笔支出已在另一个标签页中删除，编辑表单已关闭。",
      });
    });
  }, [expenses, formState, loadStatus]);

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
              message: "支出已删除并从账号云端移除。",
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
        (total, expense) => total + expense.amountCents,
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
          totals[expense.category] + expense.amountCents,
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

  function announceCloudChange() {
    syncChannelRef.current?.postMessage("refresh");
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

  async function handleSaveExpense(expenseInput: ExpenseInput) {
    if (operationStatus) {
      return;
    }

    setDeletedExpense(null);
    setFeedback(null);
    setOperationStatus("saving");

    try {
      if (formState?.mode === "edit") {
        if (!expenses.some((expense) => expense.id === formState.expense.id)) {
          setIsFormDirty(false);
          setFormState(null);
          setFeedback({
            tone: "warning",
            message: "这笔支出已在另一个标签页中删除，无法保存修改。",
          });
          return;
        }

        const updatedExpense = await updateExpenseRecord(
          supabase,
          formState.expense.id,
          expenseInput,
        );
        setExpenses((currentExpenses) =>
          sortExpenses(
            currentExpenses.map((expense) =>
              expense.id === updatedExpense.id ? updatedExpense : expense,
            ),
          ),
        );
        setIsFormDirty(false);
        setFormState(null);
        setFeedback({ tone: "success", message: "支出已更新并保存到账号云端。" });
        announceCloudChange();
        return;
      }

      const newExpense = await createExpenseRecord(supabase, expenseInput);
      setExpenses((currentExpenses) =>
        sortExpenses([...currentExpenses, newExpense]),
      );
      setIsFormDirty(false);
      setFormState(null);
      setFeedback({ tone: "success", message: "支出已添加并保存到账号云端。" });
      announceCloudChange();
    } catch {
      setFeedback({
        tone: "warning",
        message: "保存失败，云端数据没有改变，请检查网络后重试。",
      });
    } finally {
      setOperationStatus(null);
    }
  }

  function handleCancelForm() {
    if (!canLeaveCurrentForm()) {
      return;
    }

    setIsFormDirty(false);
    setFormState(null);
  }

  async function handleDeleteExpense() {
    if (formState?.mode !== "edit" || operationStatus) {
      return;
    }

    const expenseToDelete = formState.expense;
    const confirmed = window.confirm(
      `确定删除“${expenseToDelete.note || "无备注支出"}”吗？删除后可在 10 秒内撤销。`,
    );

    if (!confirmed) {
      return;
    }

    setOperationStatus("deleting");
    setFeedback(null);

    try {
      await deleteExpenseRecord(supabase, expenseToDelete.id);
      setExpenses((currentExpenses) =>
        currentExpenses.filter((expense) => expense.id !== expenseToDelete.id),
      );
      setIsFormDirty(false);
      setDeletedExpense(expenseToDelete);
      setFormState(null);
      setFeedback({
        kind: "deleted",
        tone: "success",
        message: "支出已删除并从云端移除，10 秒内可以撤销。",
      });
      announceCloudChange();
    } catch {
      setFeedback({
        tone: "warning",
        message: "删除失败，云端记录仍然保留，请检查网络后重试。",
      });
    } finally {
      setOperationStatus(null);
    }
  }

  async function handleUndoDelete() {
    if (!deletedExpense || operationStatus) {
      return;
    }

    setOperationStatus("restoring");
    const expenseInput: ExpenseInput = {
      amountCents: deletedExpense.amountCents,
      category: deletedExpense.category,
      date: deletedExpense.date,
      note: deletedExpense.note,
    };

    try {
      const restoredExpense = await createExpenseRecord(supabase, expenseInput);
      setExpenses((currentExpenses) =>
        sortExpenses([...currentExpenses, restoredExpense]),
      );
      setDeletedExpense(null);
      setFeedback({
        tone: "success",
        message: "已恢复刚刚删除的支出，并保存到云端。",
      });
      announceCloudChange();
    } catch {
      setFeedback({
        kind: "deleted",
        tone: "warning",
        message: "恢复失败，请检查网络后再次点击撤销。",
      });
    } finally {
      setOperationStatus(null);
    }
  }

  async function handleImportLocalExpenses() {
    if (
      localDataState?.kind !== "loaded" ||
      localDataState.expenses.length === 0 ||
      operationStatus
    ) {
      return;
    }

    const confirmed = window.confirm(
      `将 ${localDataState.expenses.length} 笔本地支出添加到当前账号的云端数据吗？原 localStorage 数据会继续保留。`,
    );
    if (!confirmed) {
      return;
    }

    setOperationStatus("importing");
    setFeedback(null);

    try {
      const importedExpenses = await createExpenseRecords(
        supabase,
        localDataState.expenses.map(({ amountCents, category, date, note }) => ({
          amountCents,
          category,
          date,
          note,
        })),
      );
      setExpenses((currentExpenses) =>
        sortExpenses([...currentExpenses, ...importedExpenses]),
      );

      const receiptSaved = markExpenseStorageImported(
        window.localStorage,
        userId,
        localDataState.sourceFingerprint,
      );
      if (receiptSaved) {
        setLocalDataState(null);
      }

      setFeedback({
        tone: receiptSaved ? "success" : "warning",
        message: receiptSaved
          ? `已将 ${importedExpenses.length} 笔本地支出导入云端；原 localStorage 数据仍然保留。`
          : `已将 ${importedExpenses.length} 笔支出导入云端，但浏览器无法记录导入状态。原数据仍保留，请勿重复导入。`,
      });
      announceCloudChange();
    } catch {
      setFeedback({
        tone: "warning",
        message: "本地支出导入失败，云端列表没有改变，原 localStorage 数据仍然保留。请稍后重试。",
      });
    } finally {
      setOperationStatus(null);
    }
  }

  let localDataMessage: string | null = null;
  if (localDataState?.kind === "loaded" && localDataState.expenses.length > 0) {
    localDataMessage = `检测到 ${localDataState.expenses.length} 笔可导入的本地支出。导入会添加到当前账号，原 localStorage 数据不会删除。`;
    if (localDataState.recovered) {
      localDataMessage += " 无法识别的损坏记录会被跳过。";
    }
  } else if (localDataState?.kind === "invalid") {
    localDataMessage =
      "检测到无法读取的旧本地数据。当前页面已安全切换到账号云端数据，旧内容仍原样保留。";
  } else if (localDataState?.kind === "unavailable") {
    localDataMessage =
      "无法检查此浏览器中的旧本地数据。当前页面展示账号云端数据，未执行任何本地删除操作。";
  }

  const currentMonthLabel = currentDate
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
            <div className="account-actions">
              <span className="account-email" title={userEmail}>
                {userEmail}
              </span>
              <form action={logout}>
                <button className="button-secondary logout-button" type="submit">
                  退出
                </button>
              </form>
            </div>
            <p className="month-label" aria-label={`当前账单月份：${currentMonthLabel}`}>
              <span aria-hidden="true" className="month-dot" />
              {currentMonthLabel}
            </p>
            {loadStatus === "ready" ? (
              <button className="button-primary add-expense-button" type="button" onClick={openAddForm}>
                添加支出
              </button>
            ) : null}
          </div>
        </header>

        {loadStatus === "loading" ? (
          <section className="loading-state" aria-live="polite">
            正在读取账号云端支出…
          </section>
        ) : loadStatus === "error" ? (
          <section className="loading-state load-error-state" role="alert">
            <h2>支出载入失败</h2>
            <p>{loadError}</p>
            <button
              className="button-primary"
              onClick={() => void loadCloudExpenses()}
              type="button"
            >
              重新载入
            </button>
          </section>
        ) : (
          <>
            {localDataMessage ? (
              <div className="local-data-notice" role="note">
                <span>{localDataMessage}</span>
                {localDataState?.kind === "loaded" &&
                localDataState.expenses.length > 0 ? (
                  <button
                    className="button-secondary local-data-import-button"
                    disabled={operationStatus !== null}
                    onClick={() => void handleImportLocalExpenses()}
                    type="button"
                  >
                    {operationStatus === "importing" ? "正在导入…" : "导入到云端"}
                  </button>
                ) : null}
              </div>
            ) : null}

            {feedback ? (
              <div className={`feedback-banner feedback-${feedback.tone}`} role="status">
                <span>{feedback.message}</span>
                {feedback.kind === "deleted" && deletedExpense ? (
                  <button className="feedback-action" type="button" onClick={handleUndoDelete}>
                    {operationStatus === "restoring" ? "正在恢复…" : "撤销删除"}
                  </button>
                ) : null}
              </div>
            ) : null}

            {formState ? (
              <ExpenseForm
                defaultDate={currentDate}
                initialExpense={formState.mode === "edit" ? formState.expense : undefined}
                key={formState.mode === "edit" ? formState.expense.id : "add"}
                isSubmitting={operationStatus !== null}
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
                            {currencyFormatter.format(expense.amountCents / 100)}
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
