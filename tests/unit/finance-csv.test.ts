import { describe, expect, it } from "vitest";
import { createFinanceCsv, parseFinanceCsv } from "@/domain/finance/csv";

describe("finance CSV export", () => {
  it("round-trips commas, quotes, and line breaks", () => {
    const csv = createFinanceCsv(
      ["description", "internal_note"],
      [
        {
          description: 'Consulting, "August"',
          internal_note: "First line\nSecond line",
        },
      ],
    );

    expect(parseFinanceCsv(csv)).toEqual([
      {
        description: 'Consulting, "August"',
        internal_note: "First line\nSecond line",
      },
    ]);
  });

  it("reads semicolon-separated files when asked", () => {
    expect(
      parseFinanceCsv('Datum;Text\r\n2026/01/02;"a;b"', { delimiter: ";" }),
    ).toEqual([{ datum: "2026/01/02", text: "a;b" }]);
  });
});
