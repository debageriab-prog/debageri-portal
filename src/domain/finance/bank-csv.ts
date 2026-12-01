import { parseFinanceCsv, type CsvRow } from "@/domain/finance/csv";

/** One movement on the bank account as the bank's CSV export lists it. */
export type BankCsvRow = {
  /** 1-based line in the file, header excluded, for messages. */
  row: number;
  date: string;
  /** Signed: money in is positive, money out negative. */
  amountMinor: number;
  counterparty: string;
  reference: string;
  details: string;
  message: string;
  bankNote: string;
  balanceAfterMinor: number | null;
  importKey: string;
};

export type BankCsvError = {
  row: number;
  message:
    | "bankImportRowDate"
    | "bankImportRowAmount"
    | "bankImportRowCurrency"
    | "bankImportRowBalance";
};

export type BankCsvResult = { rows: BankCsvRow[]; errors: BankCsvError[] };

export class BankCsvFormatError extends Error {
  constructor(
    public code:
      "bankImportUnreadable" | "bankImportHeaders" | "bankImportEmpty",
  ) {
    super(code);
  }
}

/** Banks whose CSV export can be read; each bank lays its file out its own way. */
export const BANK_FORMATS = ["nordea"] as const;
export type BankFormat = (typeof BANK_FORMATS)[number];

/** Column names Nordea uses, in Swedish and English, lower case. */
const NORDEA_COLUMNS = {
  date: ["datum", "bokföringsdag", "booking date", "date"],
  amount: ["belopp", "amount"],
  sender: ["avsändare", "sender"],
  recipient: ["mottagare", "recipient"],
  name: ["namn", "name"],
  details: ["ytterligare detaljer", "rubrik", "title", "details"],
  message: ["meddelande", "message"],
  note: ["egna anteckningar", "notes", "own notes"],
  balance: ["saldo", "balance"],
  currency: ["valuta", "currency"],
} as const;

type Column = keyof typeof NORDEA_COLUMNS;
type Columns = Record<Column, readonly string[]>;

const BANK_COLUMNS: Record<BankFormat, Columns> = { nordea: NORDEA_COLUMNS };

function column(columns: Columns, row: CsvRow, name: Column) {
  for (const header of columns[name])
    if (header in row) return (row[header] ?? "").trim();
  return "";
}

function hasColumn(columns: Columns, row: CsvRow, name: Column) {
  return columns[name].some((header) => header in row);
}

/** `2026/11/30` or `2026-11-30` as an ISO date, or null when not a real day. */
export function parseBankDate(value: string) {
  const match = /^(\d{4})[/-](\d{2})[/-](\d{2})$/.exec(value.trim());
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === iso
    ? iso
    : null;
}

/**
 * A bank amount such as `-226162,00`, `1 234,56`, `1.234,56` or `34702.04`
 * in öre, or null. Uses no floating point.
 */
export function parseBankAmount(value: string) {
  let text = value
    .trim()
    .replace(/[\s  ]/g, "")
    .replace(/^−/, "-");
  if (text.includes(",") && text.includes(".")) text = text.replaceAll(".", "");
  text = text.replace(",", ".");
  const match = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const minor =
    Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(minor)) return null;
  return match[1] === "-" ? -minor : minor;
}

/** A short, stable hash (cyrb53) of a string, as hex. */
function hash(text: string) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, "0") +
    (h1 >>> 0).toString(16).padStart(8, "0")
  );
}

/**
 * Identifies a bank row across exports. Identical rows in one file (two equal
 * payments on the same day) are told apart by their order, which the bank
 * keeps when the same days are exported again.
 */
export function bankImportKey(
  row: Omit<BankCsvRow, "row" | "importKey">,
  occurrence: number,
) {
  const content = [
    row.date,
    row.amountMinor,
    row.counterparty,
    row.reference,
    row.details,
    row.message,
    row.balanceAfterMinor ?? "",
  ].join("\u001f");
  return `${row.date}_${row.amountMinor}_${hash(content)}_${occurrence}`;
}

/** Reads a bank CSV export; throws `BankCsvFormatError` for a wrong file. */
export function parseBankCsv(
  source: string,
  bank: BankFormat = "nordea",
): BankCsvResult {
  const columns = BANK_COLUMNS[bank];
  const value = (row: CsvRow, name: Column) => column(columns, row, name);
  const header = source.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";
  const delimiter =
    header.split(";").length > header.split(",").length ? ";" : ",";
  let records: CsvRow[];
  try {
    records = parseFinanceCsv(source, { delimiter });
  } catch {
    throw new BankCsvFormatError("bankImportUnreadable");
  }
  const first = records[0];
  if (!first) throw new BankCsvFormatError("bankImportEmpty");
  if (
    !hasColumn(columns, first, "date") ||
    !hasColumn(columns, first, "amount")
  )
    throw new BankCsvFormatError("bankImportHeaders");

  const rows: BankCsvRow[] = [];
  const errors: BankCsvError[] = [];
  const seen = new Map<string, number>();
  records.forEach((record, index) => {
    const row = index + 1;
    const date = parseBankDate(value(record, "date"));
    if (!date) return errors.push({ row, message: "bankImportRowDate" });
    const amountMinor = parseBankAmount(value(record, "amount"));
    if (amountMinor === null || amountMinor === 0)
      return errors.push({ row, message: "bankImportRowAmount" });
    const currency = value(record, "currency").toUpperCase();
    if (currency && currency !== "SEK")
      return errors.push({ row, message: "bankImportRowCurrency" });
    const balanceText = value(record, "balance");
    const balanceAfterMinor = balanceText ? parseBankAmount(balanceText) : null;
    if (balanceText && balanceAfterMinor === null)
      return errors.push({ row, message: "bankImportRowBalance" });
    const content = {
      date,
      amountMinor,
      counterparty: value(record, "name"),
      reference:
        amountMinor < 0
          ? value(record, "recipient") || value(record, "sender")
          : value(record, "sender") || value(record, "recipient"),
      details: value(record, "details"),
      message: value(record, "message"),
      bankNote: value(record, "note"),
      balanceAfterMinor,
    };
    const base = bankImportKey(content, 0);
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    rows.push({
      row,
      ...content,
      importKey: bankImportKey(content, occurrence),
    });
  });
  return { rows, errors };
}

/** What the bank row is about, for lists: the name, else its details. */
export function bankTransactionText(row: {
  counterparty: string;
  details: string;
  message: string;
}) {
  const title = row.counterparty || row.details || row.message;
  const extra = [row.details, row.message].find(
    (value) => value && value !== title,
  );
  return extra ? `${title} · ${extra}` : title;
}

/** A ledger record as reconciling a bank transaction needs it. */
export type BankLinkedRecord = {
  direction: "income" | "expense";
  grossMinor: number;
  status: "posted" | "reversal";
  reversedByTransactionId: string | null;
};

export type BankMatchStatus = "unmatched" | "partial" | "matched";

/** Whether a linked record still counts: reversed ones cancel out. */
export const countsTowardBank = (record: BankLinkedRecord) =>
  record.status !== "reversal" && !record.reversedByTransactionId;

/** Money the record moved, signed like the bank: income in, expenses out. */
export const signedRecordMinor = (record: BankLinkedRecord) =>
  record.direction === "income" ? record.grossMinor : -record.grossMinor;

/**
 * How far the linked income and expenses explain the bank amount. Records
 * may be dated on other days; only the amounts are compared.
 */
export function bankMatchStatus(
  amountMinor: number,
  records: readonly BankLinkedRecord[],
) {
  const counted = records.filter(countsTowardBank);
  const linkedMinor = counted.reduce(
    (sum, record) => sum + signedRecordMinor(record),
    0,
  );
  const differenceMinor = amountMinor - linkedMinor;
  const status: BankMatchStatus =
    counted.length === 0
      ? "unmatched"
      : differenceMinor === 0
        ? "matched"
        : "partial";
  return { linkedMinor, differenceMinor, status };
}
