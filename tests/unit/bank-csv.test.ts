import { describe, expect, it } from "vitest";
import {
  BANK_FORMATS,
  BankCsvFormatError,
  bankMatchStatus,
  bankTransactionText,
  parseBankAmount,
  parseBankCsv,
  parseBankDate,
} from "@/domain/finance/bank-csv";

/** Made-up rows in the layout of a Nordea business account export. */
const nordeaExport = [
  "Datum;Belopp;Avsändare;Mottagare;Namn;Ytterligare detaljer;Meddelande;Egna anteckningar;Saldo;Valuta;",
  "2026/03/31;-120,00;;111-2222;Example Telecom AB;Example Telecom AB;900100200;;50000,00;SEK;",
  "2026/03/31;2500,50;;;;REF0001;REF0001;;;SEK;",
  "2026/03/31;2500,50;;;;REF0001;REF0001;;;SEK;",
  "2026/03/13;-45000,00;;5050-1055;SKATTEVERKET;SKATTEVERKET;1234567890;;52620,00;SEK;",
  "2026/03/02;-1 500,00;;;;Transfer to savings;Savings;Moving money;97620,00;SEK;",
  "2026/02/30;-10,00;;;;Bad date;;;;SEK;",
  "2026/03/01;abc;;;;Bad amount;;;;SEK;",
  "2026/03/01;-10,00;;;;Euro;;;;EUR;",
].join("\r\n");

describe("parseBankDate", () => {
  it("reads slashes and dashes and rejects days that do not exist", () => {
    expect(parseBankDate("2026/11/30")).toBe("2026-11-30");
    expect(parseBankDate("2026-11-30")).toBe("2026-11-30");
    expect(parseBankDate("2026/02/30")).toBeNull();
    expect(parseBankDate("30/11/2026")).toBeNull();
  });
});

describe("parseBankAmount", () => {
  it("reads Swedish amounts without floating point errors", () => {
    expect(parseBankAmount("-226162,00")).toBe(-22_616_200);
    expect(parseBankAmount("34702,04")).toBe(3_470_204);
    expect(parseBankAmount("1 234,5")).toBe(123_450);
    expect(parseBankAmount("1.234,56")).toBe(123_456);
    expect(parseBankAmount("-6,69")).toBe(-669);
    expect(parseBankAmount("0,29")).toBe(29);
    expect(parseBankAmount("−100")).toBe(-10_000);
  });

  it("rejects text and too many decimals", () => {
    expect(parseBankAmount("abc")).toBeNull();
    expect(parseBankAmount("1,234")).toBeNull();
    expect(parseBankAmount("")).toBeNull();
  });
});

describe("parseBankCsv", () => {
  it("reads a semicolon export with a trailing empty column", () => {
    const { rows, errors } = parseBankCsv(nordeaExport);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({
      row: 1,
      date: "2026-03-31",
      amountMinor: -12_000,
      counterparty: "Example Telecom AB",
      reference: "111-2222",
      message: "900100200",
      balanceAfterMinor: 5_000_000,
    });
    expect(rows[1]!.balanceAfterMinor).toBeNull();
    expect(rows[4]).toMatchObject({
      amountMinor: -150_000,
      bankNote: "Moving money",
    });
    expect(errors).toEqual([
      { row: 6, message: "bankImportRowDate" },
      { row: 7, message: "bankImportRowAmount" },
      { row: 8, message: "bankImportRowCurrency" },
    ]);
  });

  it("tells identical rows apart and gives the same keys on re-import", () => {
    const first = parseBankCsv(nordeaExport).rows;
    expect(first[1]!.importKey).not.toBe(first[2]!.importKey);
    expect(new Set(first.map((row) => row.importKey)).size).toBe(first.length);
    // A later export with a newer row on top keeps the earlier keys.
    const later = parseBankCsv(
      nordeaExport.replace(
        "\r\n",
        "\r\n2026/04/01;-99,00;;;;Newer;;;;SEK;\r\n",
      ),
    ).rows;
    expect(later.slice(1).map((row) => row.importKey)).toEqual(
      first.map((row) => row.importKey),
    );
  });

  it("reads the file in the layout of the chosen bank", () => {
    expect(BANK_FORMATS).toContain("nordea");
    expect(parseBankCsv(nordeaExport, "nordea").rows).toHaveLength(5);
  });

  it("refuses files that are not bank exports", () => {
    expect(() => parseBankCsv("name,value\r\na,1")).toThrow(BankCsvFormatError);
    expect(() => parseBankCsv("Datum;Belopp")).toThrow(BankCsvFormatError);
  });

  it("describes a row by its name, else its details", () => {
    const [telecom, reference] = parseBankCsv(nordeaExport).rows;
    expect(bankTransactionText(telecom!)).toBe(
      "Example Telecom AB · 900100200",
    );
    expect(bankTransactionText(reference!)).toBe("REF0001");
  });
});

describe("bankMatchStatus", () => {
  const expense = (grossMinor: number) => ({
    direction: "expense" as const,
    grossMinor,
    status: "posted" as const,
    reversedByTransactionId: null,
  });

  it("is unmatched with nothing linked", () => {
    expect(bankMatchStatus(-10_000, [])).toEqual({
      linkedMinor: 0,
      differenceMinor: -10_000,
      status: "unmatched",
    });
  });

  it("matches when several records add up to the payment", () => {
    expect(
      bankMatchStatus(-4_500_000, [expense(3_000_000), expense(1_500_000)]),
    ).toEqual({
      linkedMinor: -4_500_000,
      differenceMinor: 0,
      status: "matched",
    });
  });

  it("is partial when the records do not add up", () => {
    expect(bankMatchStatus(-4_500_000, [expense(3_000_000)])).toMatchObject({
      differenceMinor: -1_500_000,
      status: "partial",
    });
    expect(
      bankMatchStatus(1_000, [
        { ...expense(500), direction: "income" },
        expense(200),
      ]),
    ).toMatchObject({ linkedMinor: 300, differenceMinor: 700 });
  });

  it("leaves out reversed records and reversals", () => {
    expect(
      bankMatchStatus(-10_000, [
        { ...expense(10_000), reversedByTransactionId: "r1" },
        { ...expense(-10_000), status: "reversal" },
      ]),
    ).toMatchObject({ linkedMinor: 0, status: "unmatched" });
  });
});
