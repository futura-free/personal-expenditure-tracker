import { expenseCategories, type Expense, type ExpenseCategory } from "@/types/expense";

export const EXPENSE_STORAGE_KEY = "personal-expenditure-tracker:v1";

interface ExpenseStorageV1 {
  version: 1;
  expenses: Array<Omit<Expense, "amountCents"> & { amount: number }>;
}

export type ExpenseStorageReadResult =
  | { kind: "missing" }
  | { kind: "invalid" }
  | { kind: "unavailable" }
  | {
      kind: "loaded";
      expenses: Expense[];
      migrated: boolean;
      recovered: boolean;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isValidExpenseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsedDate = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
}

function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return (
    typeof value === "string" &&
    expenseCategories.includes(value as ExpenseCategory)
  );
}

function normalizeStoredAmountCents(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  const cents = Math.round(value * 100);
  if (!Number.isSafeInteger(cents) || Math.abs(value * 100 - cents) > 1e-7) {
    return null;
  }

  return cents;
}

function normalizeStoredExpense(value: unknown): Expense | null {
  if (!isRecord(value)) {
    return null;
  }

  const amountCents = normalizeStoredAmountCents(value.amount);
  if (
    typeof value.id !== "string" ||
    value.id.trim() === "" ||
    typeof value.date !== "string" ||
    !isValidExpenseDate(value.date) ||
    !isExpenseCategory(value.category) ||
    amountCents === null
  ) {
    return null;
  }

  let note = "";
  if (typeof value.note === "string") {
    note = value.note;
  } else {
    const legacyNoteParts = [value.description, value.merchant].filter(
      (part): part is string => typeof part === "string" && part.trim() !== "",
    );
    note = legacyNoteParts.join(" · ");
  }

  return {
    id: value.id,
    date: value.date,
    note: note.trim(),
    category: value.category,
    amountCents,
  };
}

function parseStoredExpenses(rawValue: string): ExpenseStorageReadResult {
  let parsedValue: unknown;
  try {
    parsedValue = JSON.parse(rawValue);
  } catch {
    return { kind: "invalid" };
  }

  let rawExpenses: unknown[];
  let migrated = false;

  if (Array.isArray(parsedValue)) {
    rawExpenses = parsedValue;
    migrated = true;
  } else if (isRecord(parsedValue) && Array.isArray(parsedValue.expenses)) {
    if (parsedValue.version !== undefined && parsedValue.version !== 1) {
      return { kind: "invalid" };
    }
    rawExpenses = parsedValue.expenses;
    migrated = parsedValue.version !== 1;
  } else {
    return { kind: "invalid" };
  }

  const expenses = rawExpenses
    .map(normalizeStoredExpense)
    .filter((expense): expense is Expense => expense !== null);

  return {
    kind: "loaded",
    expenses,
    migrated,
    recovered: expenses.length !== rawExpenses.length,
  };
}

export function readExpenseStorage(
  storage: Pick<Storage, "getItem">,
): ExpenseStorageReadResult {
  let rawValue: string | null;
  try {
    rawValue = storage.getItem(EXPENSE_STORAGE_KEY);
  } catch {
    return { kind: "unavailable" };
  }

  if (rawValue === null || rawValue.trim() === "") {
    return { kind: "missing" };
  }

  return parseStoredExpenses(rawValue);
}

export function writeExpenseStorage(
  storage: Pick<Storage, "setItem">,
  expenses: Expense[],
) {
  const value: ExpenseStorageV1 = {
    version: 1,
    expenses: expenses.map(({ amountCents, ...expense }) => ({
      ...expense,
      amount: amountCents / 100,
    })),
  };

  try {
    storage.setItem(EXPENSE_STORAGE_KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
