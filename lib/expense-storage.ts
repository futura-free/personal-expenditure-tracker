import { expenseCategories, type Expense, type ExpenseCategory } from "@/types/expense";

export const EXPENSE_STORAGE_KEY = "personal-expenditure-tracker:v1";
const EXPENSE_IMPORT_RECEIPT_KEY =
  "personal-expenditure-tracker:cloud-import-receipts:v1";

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
      sourceFingerprint: string;
    };

interface ExpenseImportReceiptsV1 {
  version: 1;
  users: Record<string, string>;
}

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
  if (
    !Number.isSafeInteger(cents) ||
    cents > 2_147_483_647 ||
    Math.abs(value * 100 - cents) > 1e-7
  ) {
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

  const normalizedNote = note.trim();
  if (normalizedNote.length > 500) {
    return null;
  }

  return {
    id: value.id,
    date: value.date,
    note: normalizedNote,
    category: value.category,
    amountCents,
  };
}

function fingerprintStorageValue(value: string) {
  let firstHash = 0x811c9dc5;
  let secondHash = 0x9e3779b9;

  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    firstHash = Math.imul(firstHash ^ code, 0x01000193);
    secondHash = Math.imul(secondHash ^ code, 0x85ebca6b);
  }

  return `${value.length.toString(36)}-${(firstHash >>> 0).toString(36)}-${(
    secondHash >>> 0
  ).toString(36)}`;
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
    sourceFingerprint: fingerprintStorageValue(rawValue),
  };
}

function parseImportReceipts(rawValue: string | null): ExpenseImportReceiptsV1 {
  if (!rawValue) {
    return { version: 1, users: {} };
  }

  try {
    const value: unknown = JSON.parse(rawValue);
    if (
      isRecord(value) &&
      value.version === 1 &&
      isRecord(value.users) &&
      Object.values(value.users).every((fingerprint) => typeof fingerprint === "string")
    ) {
      return {
        version: 1,
        users: value.users as Record<string, string>,
      };
    }
  } catch {
    // A damaged receipt must not block access to the original local expenses.
  }

  return { version: 1, users: {} };
}

export function hasImportedExpenseStorage(
  storage: Pick<Storage, "getItem">,
  userId: string,
  sourceFingerprint: string,
) {
  try {
    const receipts = parseImportReceipts(storage.getItem(EXPENSE_IMPORT_RECEIPT_KEY));
    return receipts.users[userId] === sourceFingerprint;
  } catch {
    return false;
  }
}

export function markExpenseStorageImported(
  storage: Pick<Storage, "getItem" | "setItem">,
  userId: string,
  sourceFingerprint: string,
) {
  try {
    const receipts = parseImportReceipts(storage.getItem(EXPENSE_IMPORT_RECEIPT_KEY));
    receipts.users[userId] = sourceFingerprint;
    storage.setItem(EXPENSE_IMPORT_RECEIPT_KEY, JSON.stringify(receipts));
    return true;
  } catch {
    return false;
  }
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
