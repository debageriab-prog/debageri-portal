import { describe, expect, it } from "vitest";
import {
  categoriesInMonths,
  compareMonths,
  type ComparableTransaction,
} from "@/domain/finance/month-comparison";

let next = 0;
function record(
  overrides: Partial<ComparableTransaction> & {
    date: string;
    categoryId: string;
  },
): ComparableTransaction {
  next += 1;
  return {
    id: `t${next}`,
    direction: "expense",
    netMinor: 100_00,
    status: "posted",
    consultantId: null,
    employeeId: null,
    visibleDescription: "",
    reversedByTransactionId: null,
    ...overrides,
  };
}

describe("compareMonths", () => {
  const transactions = [
    record({
      date: "2026-09-25",
      categoryId: "salary",
      employeeId: "anna",
      netMinor: 30_000_00,
      visibleDescription: "Lön 2026-09 Anna",
    }),
    record({
      date: "2026-09-25",
      categoryId: "salary",
      employeeId: "bo",
      netMinor: 28_000_00,
      visibleDescription: "Lön 2026-09 Bo",
    }),
    record({
      date: "2026-09-02",
      categoryId: "rent",
      netMinor: 5_000_00,
      visibleDescription: "Office rent September",
    }),
    record({
      date: "2026-09-30",
      categoryId: "sales",
      direction: "income",
      netMinor: 120_000_00,
    }),
    record({
      date: "2026-10-25",
      categoryId: "salary",
      employeeId: "anna",
      netMinor: 31_000_00,
      visibleDescription: "Lön 2026-10 Anna",
    }),
    record({
      date: "2026-10-03",
      categoryId: "rent",
      netMinor: 5_000_00,
      visibleDescription: "Hyra kontor",
    }),
    record({
      date: "2026-10-31",
      categoryId: "sales",
      direction: "income",
      netMinor: 110_000_00,
    }),
  ];

  it("totals income and expense for both months", () => {
    const result = compareMonths(transactions, "2026-09", "2026-10");
    expect(result.source).toEqual({
      incomeMinor: 120_000_00,
      expenseMinor: 63_000_00,
      resultMinor: 57_000_00,
    });
    expect(result.target).toEqual({
      incomeMinor: 110_000_00,
      expenseMinor: 36_000_00,
      resultMinor: 74_000_00,
    });
  });

  it("sums each category, income first", () => {
    const result = compareMonths(transactions, "2026-09", "2026-10");
    expect(result.categories).toEqual([
      {
        categoryId: "sales",
        direction: "income",
        sourceMinor: 120_000_00,
        targetMinor: 110_000_00,
      },
      {
        categoryId: "salary",
        direction: "expense",
        sourceMinor: 58_000_00,
        targetMinor: 31_000_00,
      },
      {
        categoryId: "rent",
        direction: "expense",
        sourceMinor: 5_000_00,
        targetMinor: 5_000_00,
      },
    ]);
  });

  it("shows each category and person whose expense total differs", () => {
    const result = compareMonths(transactions, "2026-09", "2026-10");
    // The rent is equal in both months, whatever its day or description.
    expect(result.expenseDifferences).toEqual([
      {
        categoryId: "salary",
        personId: "anna",
        sourceMinor: 30_000_00,
        targetMinor: 31_000_00,
        sourceCount: 1,
        targetCount: 1,
      },
      {
        categoryId: "salary",
        personId: "bo",
        sourceMinor: 28_000_00,
        targetMinor: 0,
        sourceCount: 1,
        targetCount: 0,
      },
    ]);
  });

  it("matches a salary paid on another day with another description", () => {
    const salaries = [
      record({
        date: "2026-11-03",
        categoryId: "salary",
        employeeId: "anna",
        netMinor: 30_000_00,
        visibleDescription: "Lön november",
      }),
      record({
        date: "2026-10-27",
        categoryId: "salary",
        employeeId: "anna",
        netMinor: 30_000_00,
        visibleDescription: "Salary Anna",
      }),
    ];
    expect(
      compareMonths(salaries, "2026-11", "2026-10").expenseDifferences,
    ).toEqual([]);
  });

  it("compares the sum of several payments for one person", () => {
    const insurance = [
      ...[400_00, 400_00].map((netMinor) =>
        record({
          date: "2026-11-10",
          categoryId: "insurance",
          consultantId: "cleo",
          netMinor,
        }),
      ),
      ...[400_00, 400_00, 400_00].map((netMinor) =>
        record({
          date: "2026-10-10",
          categoryId: "insurance",
          consultantId: "cleo",
          netMinor,
        }),
      ),
      // Two payments that add up to the other month's one are equal.
      ...[250_00, 250_00].map((netMinor) =>
        record({
          date: "2026-11-15",
          categoryId: "insurance",
          consultantId: "noah",
          netMinor,
        }),
      ),
      record({
        date: "2026-10-15",
        categoryId: "insurance",
        consultantId: "noah",
        netMinor: 500_00,
      }),
    ];
    expect(
      compareMonths(insurance, "2026-11", "2026-10").expenseDifferences,
    ).toEqual([
      {
        categoryId: "insurance",
        personId: "cleo",
        sourceMinor: 800_00,
        targetMinor: 1_200_00,
        sourceCount: 2,
        targetCount: 3,
      },
    ]);
  });

  it("keeps company expenses apart from each person's", () => {
    const records = [
      record({ date: "2026-11-01", categoryId: "phone", netMinor: 300_00 }),
      record({
        date: "2026-10-01",
        categoryId: "phone",
        consultantId: "cleo",
        netMinor: 300_00,
      }),
    ];
    expect(
      compareMonths(records, "2026-11", "2026-10").expenseDifferences.map(
        (row) => row.personId,
      ),
    ).toEqual([null, "cleo"]);
  });

  it("lets reversals cancel the records they reverse", () => {
    const reversed = [
      record({
        date: "2026-09-05",
        categoryId: "phone",
        reversedByTransactionId: "r1",
      }),
      record({
        id: "r1",
        date: "2026-09-06",
        categoryId: "phone",
        netMinor: -100_00,
        status: "reversal",
      }),
    ];
    const result = compareMonths(reversed, "2026-09", "2026-10");
    expect(result.expenseDifferences).toEqual([]);
    expect(result.source.expenseMinor).toBe(0);
    expect(result.categories).toEqual([]);
  });

  it("only includes the chosen categories", () => {
    const result = compareMonths(
      transactions,
      "2026-09",
      "2026-10",
      new Set(["rent"]),
    );
    expect(result.source).toEqual({
      incomeMinor: 0,
      expenseMinor: 5_000_00,
      resultMinor: -5_000_00,
    });
    expect(result.categories.map((row) => row.categoryId)).toEqual(["rent"]);
    expect(result.expenseDifferences).toEqual([]);
  });

  it("finds the categories used in either month", () => {
    expect(
      categoriesInMonths(transactions, ["2026-10", "2026-11"]).sort(),
    ).toEqual(["rent", "salary", "sales"]);
  });
});
