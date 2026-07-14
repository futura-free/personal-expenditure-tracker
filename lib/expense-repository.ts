import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";
import {
  expenseCategories,
  type Expense,
  type ExpenseCategory,
  type ExpenseInput,
} from "@/types/expense";

type ExpenseClient = SupabaseClient<Database>;
type ExpenseRow = Database["public"]["Tables"]["expenses"]["Row"];

const expenseColumns =
  "id, user_id, amount_cents, category, expense_date, note, created_at, updated_at";

function isExpenseCategory(value: string): value is ExpenseCategory {
  return expenseCategories.includes(value as ExpenseCategory);
}

function toExpense(row: ExpenseRow): Expense {
  if (
    !Number.isSafeInteger(row.amount_cents) ||
    row.amount_cents <= 0 ||
    !isExpenseCategory(row.category)
  ) {
    throw new Error("数据库返回了无法识别的支出记录。");
  }

  return {
    amountCents: row.amount_cents,
    category: row.category,
    date: row.expense_date,
    id: row.id,
    note: row.note,
  };
}

function toExpenseMutation(expense: ExpenseInput) {
  return {
    amount_cents: expense.amountCents,
    category: expense.category,
    expense_date: expense.date,
    note: expense.note,
  };
}

export async function listExpenses(client: ExpenseClient) {
  const { data, error } = await client
    .from("expenses")
    .select(expenseColumns)
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  return data.map(toExpense);
}

export async function createExpense(
  client: ExpenseClient,
  expense: ExpenseInput,
) {
  const { data, error } = await client
    .from("expenses")
    .insert(toExpenseMutation(expense))
    .select(expenseColumns)
    .single();

  if (error) {
    throw error;
  }

  return toExpense(data);
}

export async function createExpenses(
  client: ExpenseClient,
  expenses: ExpenseInput[],
) {
  if (expenses.length === 0) {
    return [];
  }

  const { data, error } = await client
    .from("expenses")
    .insert(expenses.map(toExpenseMutation))
    .select(expenseColumns);

  if (error) {
    throw error;
  }

  return data.map(toExpense);
}

export async function updateExpense(
  client: ExpenseClient,
  expenseId: string,
  expense: ExpenseInput,
) {
  const { data, error } = await client
    .from("expenses")
    .update(toExpenseMutation(expense))
    .eq("id", expenseId)
    .select(expenseColumns)
    .single();

  if (error) {
    throw error;
  }

  return toExpense(data);
}

export async function deleteExpense(client: ExpenseClient, expenseId: string) {
  const { data, error } = await client
    .from("expenses")
    .delete()
    .eq("id", expenseId)
    .select("id")
    .single();

  if (error) {
    throw error;
  }

  return data.id;
}
