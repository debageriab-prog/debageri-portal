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

/** One category and person whose expenses differ between the months. */
export interface ExpenseDifferenceRow {
  categoryId: string;
  /** The employee or consultant, or null for company expenses. */
  personId: string | null;
  sourceMinor: number;
  targetMinor: number;
  sourceCount: number;
  targetCount: number;
}

export interface MonthComparison {
  source: MonthTotals;
  target: MonthTotals;
  categories: CategoryComparisonRow[];
  /** Expense totals per category and person that differ between the months. */
  expenseDifferences: ExpenseDifferenceRow[];
}

function inMonth(transaction: ComparableTransaction, month: string) {
  return transaction.date.startsWith(`${month}-`);
}

/** Reversed records and their reversals cancel out and are not counted. */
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

function personOf(transaction: ComparableTransaction) {
  return transaction.employeeId ?? transaction.consultantId ?? null;
}

/**
 * Sums each month's expenses per category and person, whatever the day or
 * description, and keeps the pairs whose totals differ: a salary paid on
 * another day of the month matches, while three insurance payments against
 * two with a different total are shown.
 */
function expenseDifferences(
  source: ComparableTransaction[],
  target: ComparableTransaction[],
) {
  const rows = new Map<string, ExpenseDifferenceRow>();
  const add = (item: ComparableTransaction, side: "source" | "target") => {
    if (item.direction !== "expense") return;
    const personId = personOf(item);
    const key = `${item.categoryId}|${personId ?? ""}`;
    const row = rows.get(key) ?? {
      categoryId: item.categoryId,
      personId,
      sourceMinor: 0,
      targetMinor: 0,
      sourceCount: 0,
      targetCount: 0,
    };
    // Reversals still count toward the sum, where they cancel the original.
    row[`${side}Minor`] += item.netMinor;
    if (standing(item)) row[`${side}Count`] += 1;
    rows.set(key, row);
  };
  for (const item of source) add(item, "source");
  for (const item of target) add(item, "target");
  return [...rows.values()].filter(
    (row) => row.sourceMinor !== row.targetMinor,
  );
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
    expenseDifferences: expenseDifferences(source, target),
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
