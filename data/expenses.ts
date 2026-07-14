import type { Expense } from "@/types/expense";

const exampleTemplates = [
  { id: "example-001", note: "梧桐小馆 · 工作日午餐", category: "餐饮", amountCents: 4200 },
  { id: "example-002", note: "上海地铁 · 日常通勤", category: "交通", amountCents: 800 },
  { id: "example-003", note: "盒马鲜生 · 日常采购", category: "购物", amountCents: 18650 },
  { id: "example-004", note: "中国电信 · 家庭宽带", category: "居住", amountCents: 12900 },
  { id: "example-005", note: "百丽宫影城 · 电影票", category: "娱乐", amountCents: 9800 },
  { id: "example-006", note: "中国移动 · 手机话费", category: "其他", amountCents: 8800 },
] satisfies Array<Omit<Expense, "date">>;

function dateInCurrentMonth(today: string, daysBefore: number) {
  const yearMonth = today.slice(0, 8);
  const currentDay = Number.parseInt(today.slice(8, 10), 10);
  const day = Math.max(1, currentDay - daysBefore);

  return `${yearMonth}${String(day).padStart(2, "0")}`;
}

export function createExampleExpenses(today: string): Expense[] {
  return exampleTemplates.map((expense, index) => ({
    ...expense,
    date: dateInCurrentMonth(today, index * 2),
  }));
}
