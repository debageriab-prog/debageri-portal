import type { FinancialTransaction } from "@/domain/types";

export type ComparableTransaction = Pick<
  FinancialTransaction,
  "id" | "direction" | "categoryId" | "date" | "netMinor" | "status"
> & {
  consultantId?: string | null;
  employeeId?: string | null;
  visibleDescription?: string;
  reversedByTransactionId?: string | null;
};

export interface MonthTotals {
  incomeMinor: number;
  expenseMinor: number;
  resultMinor: number;
}

export interface CategoryComparisonRow {
  categoryId: string;
  direction: "income" | "expense";
  sourceMinor: number;
  targetMinor: number;
}

export interface MonthComparison {
  source: MonthTotals;
  target: MonthTotals;
  categories: CategoryComparisonRow[];
  /** Source expenses with no counterpart in the target month. */
  missingInTarget: ComparableTransaction[];
  /** Target expenses with no counterpart in the source month. */
  missingInSource: ComparableTransaction[];
}

const monthWords = new Set(
  [
    "january february march april may june july august september october november december",
    "jan feb mar apr jun jul aug sep sept oct nov dec",
    "januari februari mars april maj juni juli augusti september oktober november december",
    "okt",
  ]
    .join(" ")
    .split(" "),
);

/**
 * A description without the parts that change from month to month (dates,
 * periods, month names), so "Lön 2026-09 Anna" matches "Lön 2026-10 Anna".
 */
export function recurringDescription(description: string) {
  return description
    .toLocaleLowerCase("sv-SE")
    .replace(/\d+/g, " ")
    .split(/[^\p{L}]+/u)
    .filter((word) => word && !monthWords.has(word))
    .join(" ");
}

function inMonth(transaction: ComparableTransaction, month: string) {
  return transaction.date.startsWith(`${month}-`);
}

/** Reversed records and their reversals cancel out and are left out. */
function standing(transaction: ComparableTransaction) {
  return (
    transaction.status !== "reversal" && !transaction.reversedByTransactionId
  );
}

function totalsOf(transactions: ComparableTransaction[]): MonthTotals {
  let incomeMinor = 0;
  let expenseMinor = 0;
  for (const transaction of transactions) {
    if (transaction.direction === "income") incomeMinor += transaction.netMinor;
    else expenseMinor += transaction.netMinor;
  }
  return { incomeMinor, expenseMinor, resultMinor: incomeMinor - expenseMinor };
}

function person(transaction: ComparableTransaction) {
  return transaction.employeeId ?? transaction.consultantId ?? "";
}

/**
 * Pairs source and target expenses one for one: first by category, person
 * and recurring description, then by category, person and amount. What is
 * left over on either side has no counterpart in the other month, so two
 * salaries against ten leave eight unmatched.
 */
function unmatchedExpenses(
  source: ComparableTransaction[],
  target: ComparableTransaction[],
) {
  const expenses = (items: ComparableTransaction[]) =>
    items
      .filter((item) => item.direction === "expense" && standing(item))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  let remainingSource = expenses(source);
  const remainingTarget = expenses(target);
  const keys = [
    (item: ComparableTransaction) =>
      `${item.categoryId}|${person(item)}|${recurringDescription(item.visibleDescription ?? "")}`,
    (item: ComparableTransaction) =>
      `${item.categoryId}|${person(item)}|${item.netMinor}`,
  ];
  for (const key of keys) {
    const available = new Map<string, number>();
    for (const item of remainingTarget) {
      const value = key(item);
      available.set(value, (available.get(value) ?? 0) + 1);
    }
    remainingSource = remainingSource.filter((item) => {
      const value = key(item);
      const count = available.get(value) ?? 0;
      if (count === 0) return true;
      available.set(value, count - 1);
      const index = remainingTarget.findIndex(
        (candidate) => key(candidate) === value,
      );
      remainingTarget.splice(index, 1);
      return false;
    });
  }
  return { missingInTarget: remainingSource, missingInSource: remainingTarget };
}

/**
 * Compares two calendar months (`YYYY-MM`) by net amounts, limited to the
 * given categories (all categories when `categoryIds` is null).
 */
export function compareMonths(
  transactions: ComparableTransaction[],
  sourceMonth: string,
  targetMonth: string,
  categoryIds: ReadonlySet<string> | null = null,
): MonthComparison {
  const included = transactions.filter(
    (transaction) => !categoryIds || categoryIds.has(transaction.categoryId),
  );
  const source = included.filter((item) => inMonth(item, sourceMonth));
  const target = included.filter((item) => inMonth(item, targetMonth));
  const rows = new Map<string, CategoryComparisonRow>();
  const add = (
    item: ComparableTransaction,
    side: "sourceMinor" | "targetMinor",
  ) => {
    const row = rows.get(item.categoryId) ?? {
      categoryId: item.categoryId,
      direction: item.direction,
      sourceMinor: 0,
      targetMinor: 0,
    };
    row[side] += item.netMinor;
    rows.set(item.categoryId, row);
  };
  for (const item of source) add(item, "sourceMinor");
  for (const item of target) add(item, "targetMinor");
  return {
    source: totalsOf(source),
    target: totalsOf(target),
    categories: [...rows.values()]
      .filter((row) => row.sourceMinor !== 0 || row.targetMinor !== 0)
      .sort(
        (a, b) =>
          (a.direction === b.direction
            ? 0
            : a.direction === "income"
              ? -1
              : 1) ||
          Math.max(b.sourceMinor, b.targetMinor) -
            Math.max(a.sourceMinor, a.targetMinor) ||
          a.categoryId.localeCompare(b.categoryId),
      ),
    ...unmatchedExpenses(source, target),
  };
}

/** Categories that have records in either month, for the category filter. */
export function categoriesInMonths(
  transactions: ComparableTransaction[],
  months: string[],
) {
  return [
    ...new Set(
      transactions
        .filter((item) => months.some((month) => inMonth(item, month)))
        .map((item) => item.categoryId),
    ),
  ];
}
