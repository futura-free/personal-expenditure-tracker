import { FormEvent, useState } from "react";

import { isValidExpenseDate } from "@/lib/expense-storage";
import {
  expenseCategories,
  type Expense,
  type ExpenseCategory,
  type ExpenseInput,
} from "@/types/expense";

interface ExpenseFormProps {
  defaultDate: string;
  initialExpense?: Expense;
  isSubmitting: boolean;
  onCancel: () => void;
  onDelete?: () => void;
  onDirtyChange: (isDirty: boolean) => void;
  onSubmit: (expense: ExpenseInput) => void;
}

interface FormErrors {
  amount?: string;
  category?: string;
  date?: string;
}

type AmountParseResult =
  | { ok: true; amountCents: number }
  | { ok: false; message: string };

function parseAmount(amountInput: string): AmountParseResult {
  const normalizedAmount = amountInput.trim();
  if (normalizedAmount === "") {
    return { ok: false, message: "请输入金额" };
  }

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalizedAmount);
  if (!match) {
    return { ok: false, message: "请输入有效金额，最多保留两位小数" };
  }

  const wholePart = BigInt(match[1]);
  const fractionalPart = BigInt((match[2] ?? "").padEnd(2, "0"));
  const cents = wholePart * BigInt(100) + fractionalPart;

  if (cents <= BigInt(0)) {
    return { ok: false, message: "金额必须大于 0" };
  }

  if (cents > BigInt(2_147_483_647)) {
    return { ok: false, message: "金额过大，请输入较小金额" };
  }

  return { ok: true, amountCents: Number(cents) };
}

function formatAmountInput(amountCents: number) {
  const wholePart = Math.floor(amountCents / 100);
  const fractionalPart = amountCents % 100;
  return fractionalPart === 0
    ? String(wholePart)
    : `${wholePart}.${String(fractionalPart).padStart(2, "0")}`;
}

export function ExpenseForm({
  defaultDate,
  initialExpense,
  isSubmitting,
  onCancel,
  onDelete,
  onDirtyChange,
  onSubmit,
}: ExpenseFormProps) {
  const isEditing = Boolean(initialExpense);
  const initialAmount = initialExpense
    ? formatAmountInput(initialExpense.amountCents)
    : "";
  const initialCategory = initialExpense?.category ?? "";
  const initialDate = initialExpense?.date ?? defaultDate;
  const initialNote = initialExpense?.note ?? "";
  const [amount, setAmount] = useState(initialAmount);
  const [category, setCategory] = useState<ExpenseCategory | "">(initialCategory);
  const [date, setDate] = useState(initialDate);
  const [note, setNote] = useState(initialNote);
  const [errors, setErrors] = useState<FormErrors>({});

  function updateDirtyState(
    nextAmount: string,
    nextCategory: ExpenseCategory | "",
    nextDate: string,
    nextNote: string,
  ) {
    onDirtyChange(
      nextAmount !== initialAmount ||
        nextCategory !== initialCategory ||
        nextDate !== initialDate ||
        nextNote !== initialNote,
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const amountResult = parseAmount(amount);
    const nextErrors: FormErrors = {};

    if (!amountResult.ok) {
      nextErrors.amount = amountResult.message;
    }
    if (category === "") {
      nextErrors.category = "请选择类别";
    }
    if (date === "") {
      nextErrors.date = "请选择日期";
    } else if (!isValidExpenseDate(date)) {
      nextErrors.date = "请输入有效日期";
    }

    setErrors(nextErrors);
    if (!amountResult.ok || category === "" || nextErrors.date) {
      return;
    }

    onSubmit({
      amountCents: amountResult.amountCents,
      category,
      date,
      note: note.trim(),
    });
  }

  return (
    <section className="expense-form-section" aria-labelledby="expense-form-title">
      <div className="expense-form-heading">
        <div>
          <p className="section-kicker">{isEditing ? "修改记录" : "新记录"}</p>
          <h2 id="expense-form-title">{isEditing ? "编辑支出" : "添加支出"}</h2>
        </div>
        <button className="text-button" disabled={isSubmitting} type="button" onClick={onCancel}>
          取消
        </button>
      </div>

      <form aria-busy={isSubmitting} noValidate onSubmit={handleSubmit}>
        <div className="expense-form-grid">
          <div className="form-field">
            <label htmlFor="expense-amount">金额</label>
            <div className="amount-input-wrap">
              <span aria-hidden="true">¥</span>
              <input
                aria-describedby={errors.amount ? "expense-amount-error" : undefined}
                aria-invalid={Boolean(errors.amount)}
                autoFocus
                disabled={isSubmitting}
                id="expense-amount"
                inputMode="decimal"
                onChange={(event) => {
                  const nextAmount = event.target.value;
                  setAmount(nextAmount);
                  updateDirtyState(nextAmount, category, date, note);
                }}
                placeholder="0.00"
                type="text"
                value={amount}
              />
            </div>
            {errors.amount ? (
              <p className="field-error" id="expense-amount-error">
                {errors.amount}
              </p>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="expense-category">类别</label>
            <select
              aria-describedby={errors.category ? "expense-category-error" : undefined}
              aria-invalid={Boolean(errors.category)}
              id="expense-category"
              disabled={isSubmitting}
              onChange={(event) => {
                const nextCategory = event.target.value as ExpenseCategory | "";
                setCategory(nextCategory);
                updateDirtyState(amount, nextCategory, date, note);
              }}
              value={category}
            >
              <option value="">请选择类别</option>
              {expenseCategories.map((expenseCategory) => (
                <option key={expenseCategory} value={expenseCategory}>
                  {expenseCategory}
                </option>
              ))}
            </select>
            {errors.category ? (
              <p className="field-error" id="expense-category-error">
                {errors.category}
              </p>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="expense-date">日期</label>
            <input
              aria-describedby={errors.date ? "expense-date-error" : undefined}
              aria-invalid={Boolean(errors.date)}
              id="expense-date"
              disabled={isSubmitting}
              onChange={(event) => {
                const nextDate = event.target.value;
                setDate(nextDate);
                updateDirtyState(amount, category, nextDate, note);
              }}
              type="date"
              value={date}
            />
            {errors.date ? (
              <p className="field-error" id="expense-date-error">
                {errors.date}
              </p>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="expense-note">
              备注 <span>可选</span>
            </label>
            <input
              disabled={isSubmitting}
              id="expense-note"
              maxLength={500}
              onChange={(event) => {
                const nextNote = event.target.value;
                setNote(nextNote);
                updateDirtyState(amount, category, date, nextNote);
              }}
              placeholder="例如：午餐、地铁通勤"
              type="text"
              value={note}
            />
          </div>
        </div>

        <div className="form-actions">
          {isEditing && onDelete ? (
            <button className="button-danger" disabled={isSubmitting} type="button" onClick={onDelete}>
              删除支出
            </button>
          ) : null}
          <div className="form-actions-main">
            <button className="button-secondary" disabled={isSubmitting} type="button" onClick={onCancel}>
              取消
            </button>
            <button className="button-primary" disabled={isSubmitting} type="submit">
              {isSubmitting ? "正在保存…" : isEditing ? "保存修改" : "保存支出"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
