export const expenseCategories = [
  "餐饮",
  "交通",
  "购物",
  "居住",
  "娱乐",
  "其他",
] as const;

export type ExpenseCategory = (typeof expenseCategories)[number];

export interface Expense {
  id: string;
  date: string;
  note: string;
  category: ExpenseCategory;
  amountCents: number;
}

export type ExpenseInput = Omit<Expense, "id">;

export interface CategorySummary {
  category: ExpenseCategory;
  amount: number;
  percentage: number;
}
