import { describe, expect, it } from "vitest";
import {
  categoriesInMonths,
  compareMonths,
  recurringDescription,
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

describe("recurringDescription", () => {
  it("drops dates and month names", () => {
    expect(recurringDescription("Lön 2026-09 Anna Svensson")).toBe(
      "lön anna svensson",
    );
    expect(recurringDescription("Internet Telia, oktober")).toBe(
      "internet telia",
    );
    expect(recurringDescription("Rent Sep 2026")).toBe("rent");
  });
});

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

  it("lists source expenses with no counterpart in the target month", () => {
    const result = compareMonths(transactions, "2026-09", "2026-10");
    // Anna's salary matches by description, the rent by amount.
    expect(
      result.missingInTarget.map((item) => item.visibleDescription),
    ).toEqual(["Lön 2026-09 Bo"]);
    expect(result.missingInSource).toEqual([]);
  });

  it("lists target expenses with no counterpart in the source month", () => {
    const result = compareMonths(transactions, "2026-10", "2026-09");
    expect(result.missingInTarget).toEqual([]);
    expect(
      result.missingInSource.map((item) => item.visibleDescription),
    ).toEqual(["Lön 2026-09 Bo"]);
  });

  it("reports the extra salaries when one month has more", () => {
    const salaries = [
      ...["anna", "bo"].map((employeeId) =>
        record({
          date: "2026-10-25",
          categoryId: "salary",
          employeeId,
          visibleDescription: `Lön 2026-10 ${employeeId}`,
        }),
      ),
      ...["anna", "bo", "cleo", "dan"].map((employeeId) =>
        record({
          date: "2026-09-25",
          categoryId: "salary",
          employeeId,
          visibleDescription: `Lön 2026-09 ${employeeId}`,
        }),
      ),
    ];
    const result = compareMonths(salaries, "2026-10", "2026-09");
    expect(result.missingInTarget).toEqual([]);
    expect(result.missingInSource.map((item) => item.employeeId)).toEqual([
      "cleo",
      "dan",
    ]);
  });

  it("counts repeated expenses one for one", () => {
    const repeated = [
      record({ date: "2026-09-01", categoryId: "fuel", netMinor: 500_00 }),
      record({ date: "2026-09-15", categoryId: "fuel", netMinor: 700_00 }),
      record({ date: "2026-10-01", categoryId: "fuel", netMinor: 600_00 }),
    ];
    const result = compareMonths(repeated, "2026-09", "2026-10");
    expect(result.missingInTarget).toHaveLength(1);
    expect(result.missingInSource).toHaveLength(0);
  });

  it("leaves out reversed records and reversals when matching", () => {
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
    expect(result.missingInTarget).toEqual([]);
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
    expect(result.missingInTarget).toEqual([]);
  });

  it("finds the categories used in either month", () => {
    expect(
      categoriesInMonths(transactions, ["2026-10", "2026-11"]).sort(),
    ).toEqual(["rent", "salary", "sales"]);
  });
});
