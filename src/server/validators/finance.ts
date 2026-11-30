import { z } from "zod";
import {
  bookSalarySlipsSchema,
  generatePayslipsSchema,
  generateSalaryRunSchema,
  removeSalarySlipSchema,
  reverseSalarySlipSchema,
  setSalarySlipStatusSchema,
  setSalarySlipTimeReportsSchema,
  updateSalarySlipSchema,
} from "@/server/validators/salary";
import { MAX_ROUNDING_MINOR } from "@/domain/finance/calculations";
import { BANK_FORMATS } from "@/domain/finance/bank-csv";
import {
  COMPENSATION_END_CONFIRMATION,
  COMPENSATION_MODELS,
} from "@/domain/finance/compensation";

const date = z.iso.date();
const minor = z.number().int().min(0).max(10_000_000_000);
const vatRateBps = z.number().int().min(0).max(10_000);
/** Öresavrundning, plus or minus; part of the total only. */
const rounding = z
  .number()
  .int()
  .min(-MAX_ROUNDING_MINOR)
  .max(MAX_ROUNDING_MINOR)
  .default(0);

export const compensationSchema = z.object({
  action: z.literal("setCompensation"),
  userId: z.string().min(1).max(128),
  model: z.enum(COMPENSATION_MODELS),
  validFrom: date,
  validTo: date.nullable().default(null),
  shareBps: z.number().int().min(0).max(10_000),
  fixedMonthlySalaryMinor: minor.nullable(),
  requestedMonthlySalaryMinor: minor.nullable().default(null),
  confirmation: z.literal(COMPENSATION_END_CONFIRMATION).optional(),
});

export const setCompensationValidToSchema = z.object({
  action: z.literal("setCompensationValidTo"),
  agreementId: z.string().min(1).max(128),
  validTo: date,
});

const customerFields = {
  name: z.string().trim().min(2).max(160),
  contactPerson: z.string().trim().min(2).max(160),
  financeEmail: z.email().max(254),
  financeBccEmail: z.union([z.literal(""), z.email().max(254)]).default(""),
  /** Blank on a new customer takes the next number from the settings. */
  customerNumber: z.string().trim().max(20).default(""),
  orgNumber: z.string().trim().max(20).default(""),
  vatNumber: z.string().trim().max(20).default(""),
  addressLine: z.string().trim().max(160).default(""),
  postalCode: z.string().trim().max(20).default(""),
  city: z.string().trim().max(80).default(""),
  country: z.string().trim().max(80).default(""),
  defaultYourReference: z.string().trim().max(120).default(""),
  paymentTermsDays: z.number().int().min(0).max(365).nullable().default(null),
  invoiceLocale: z.enum(["sv-SE", "en-SE"]).default("sv-SE"),
};

export const customerSchema = z.object({
  action: z.literal("createCustomer"),
  ...customerFields,
});

export const updateCustomerSchema = z.object({
  action: z.literal("updateCustomer"),
  customerId: z.string().min(1).max(128),
  ...customerFields,
});

export const updateCategorySchema = z.object({
  action: z.literal("updateCategory"),
  categoryId: z.string().min(1).max(128),
  nameEn: z.string().trim().min(2).max(80),
  nameSv: z.string().trim().min(2).max(80),
  active: z.boolean(),
});

export const categorySchema = z.object({
  action: z.literal("createCategory"),
  code: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,39}$/),
  nameEn: z.string().trim().min(2).max(80),
  nameSv: z.string().trim().min(2).max(80),
  direction: z.enum(["income", "expense"]),
});

const articleFields = {
  articleNumber: z.string().trim().min(1).max(20),
  description: z.string().trim().min(1).max(200),
  unit: z.string().trim().min(1).max(10),
  unitPriceMinor: z.number().int().min(-10_000_000_000).max(10_000_000_000),
  /** `all`, `company` or a consultant's user ID. */
  consultantScope: z.string().trim().min(1).max(128),
  vatRateBps,
  validFrom: date,
  validTo: date.nullable().default(null),
};

const validRange = (value: { validFrom: string; validTo: string | null }) =>
  !value.validTo || value.validTo >= value.validFrom;

export const articleSchema = z
  .object({ action: z.literal("createArticle"), ...articleFields })
  .refine(validRange, { path: ["validTo"], message: "articleDatesInvalid" });

export const updateArticleSchema = z
  .object({
    action: z.literal("updateArticle"),
    articleId: z.string().min(1).max(128),
    ...articleFields,
  })
  .refine(validRange, { path: ["validTo"], message: "articleDatesInvalid" });

export const invoiceLineSchema = z.object({
  /** The article the row is made from; its details are copied on save. */
  articleId: z.string().min(1).max(128),
  articleNumber: z.string().trim().max(20).default(""),
  description: z.string().trim().min(1).max(200),
  quantityThousandths: z.number().int().min(-1_000_000_000).max(1_000_000_000),
  unit: z.string().trim().max(10).default(""),
  unitPriceMinor: z.number().int().min(-10_000_000_000).max(10_000_000_000),
});

const invoiceFields = {
  invoiceNumber: z.string().trim().min(1).max(60),
  consultantId: z.string().min(1).max(128).nullable(),
  customerId: z.string().min(1).max(128),
  issueDate: date,
  dueDate: date,
  /** Optional service period the invoice covers; both or neither. */
  periodFrom: date.nullable().default(null),
  periodTo: date.nullable().default(null),
  /** Ignored when `lines` are given; the rows then make up the net. */
  netMinor: minor,
  vatRateBps,
  roundingMinor: rounding,
  visibleDescription: z.string().trim().max(300).default(""),
  internalNote: z.string().trim().max(1_000).default(""),
  shareBpsOverride: z
    .number()
    .int()
    .min(0)
    .max(10_000)
    .nullable()
    .default(null),
  /** Invoice rows, each made from an invoice article. */
  /**
   * Made with the portal's invoice generator: rows from articles and a PDF.
   * Off for invoices whose file comes from another system.
   */
  useGenerator: z.boolean().default(false),
  /** Rows made from articles; only with the invoice generator. */
  lines: z.array(invoiceLineSchema).max(30).default([]),
  ourReference: z.string().trim().max(120).default(""),
  yourReference: z.string().trim().max(120).default(""),
  /** The text printed under the rows on the generated invoice. */
  invoiceText: z.string().trim().max(1_000).default(""),
  /** Generate the PDF right after saving. */
  generatePdf: z.boolean().default(false),
};

/** The invoice generator needs at least one row. */
const generatorRows = (value: { useGenerator: boolean; lines: unknown[] }) =>
  !value.useGenerator || value.lines.length > 0;

export const invoiceSchema = z
  .object({
    action: z.literal("createInvoice"),
    ...invoiceFields,
    /** The forwarded email the invoice is made from. */
    incomingEmailId: z.string().min(1).max(128).nullable().default(null),
  })
  .refine(generatorRows, { path: ["lines"] });

export const updateInvoiceSchema = z
  .object({
    action: z.literal("updateInvoice"),
    invoiceId: z.string().min(1).max(128),
    ...invoiceFields,
  })
  .refine(generatorRows, { path: ["lines"] });

/** The invoice as it is in the form, for a PDF preview before saving. */
export const previewInvoicePdfSchema = z.object({
  action: z.literal("previewInvoicePdf"),
  /** The invoice being edited, if it is saved already. */
  invoiceId: z.string().min(1).max(128).nullable().default(null),
  ...invoiceFields,
});

/** The texts a paid invoice can still change; amounts and dates stay. */
export const updateInvoiceLabelsSchema = z.object({
  action: z.literal("updateInvoiceLabels"),
  invoiceId: z.string().min(1).max(128),
  ourReference: z.string().trim().max(120).default(""),
  yourReference: z.string().trim().max(120).default(""),
  invoiceText: z.string().trim().max(1_000).default(""),
  visibleDescription: z.string().trim().max(300).default(""),
  internalNote: z.string().trim().max(1_000).default(""),
});

export const generateInvoicePdfSchema = z.object({
  action: z.literal("generateInvoicePdf"),
  invoiceId: z.string().min(1).max(128),
});

export const sendInvoiceSchema = z.object({
  action: z.literal("sendInvoiceToCustomer"),
  invoiceId: z.string().min(1).max(128),
});

export const invoiceHoursSchema = z.object({
  action: z.literal("invoiceHours"),
  consultantId: z.string().min(1).max(128),
  periodFrom: date,
  periodTo: date,
});

export const paymentSchema = z.object({
  action: z.literal("markInvoicePaid"),
  invoiceId: z.string().min(1).max(128),
  paidDate: date,
  categoryId: z.string().min(1).max(128),
});

const transactionFields = {
  direction: z.enum(["income", "expense"]),
  categoryId: z.string().min(1).max(128),
  consultantId: z.string().min(1).max(128).nullable(),
  date,
  amountMode: z.enum(["net", "gross", "netVat"]),
  amountMinor: minor,
  /** The entered VAT amount; required when `amountMode` is `netVat`. */
  vatMinor: minor.nullable().default(null),
  roundingMinor: rounding,
  vatRateBps,
  funding: z.enum(["company", "consultant"]).nullable(),
  applyConsultantShare: z.boolean().default(false),
  shareBpsOverride: z
    .number()
    .int()
    .min(0)
    .max(10_000)
    .nullable()
    .default(null),
  visibleDescription: z.string().trim().max(300).default(""),
  internalNote: z.string().trim().max(1_000).default(""),
};

export const transactionSchema = z.object({
  action: z.literal("createTransaction"),
  ...transactionFields,
  receiptId: z.string().min(1).max(128).nullable().default(null),
  requestId: z.string().min(1).max(128).nullable().default(null),
  incomingEmailId: z.string().min(1).max(128).nullable().default(null),
  /** Equipment whose purchase or sale this transaction books. */
  assetId: z.string().min(1).max(128).nullable().default(null),
  assetLink: z.enum(["purchase", "sale"]).nullable().default(null),
  /** A bank transaction the new record is linked to once saved. */
  bankTransactionId: z.string().min(1).max(128).nullable().default(null),
});

export const updateTransactionSchema = z.object({
  action: z.literal("updateTransaction"),
  transactionId: z.string().min(1).max(128),
  ...transactionFields,
});

const copiedExpenseSchema = z.object({
  categoryId: z.string().min(1).max(128),
  date,
  netMinor: minor,
  vatRateBps,
  funding: z.enum(["company", "consultant"]),
  visibleDescription: z.string().trim().max(300).default(""),
  internalNote: z.string().trim().max(1_000).default(""),
});

export const copyExpensesSchema = z.object({
  action: z.literal("createExpenseCopies"),
  consultantId: z.string().min(1).max(128).nullable(),
  expenses: z.array(copiedExpenseSchema).min(1).max(400),
});

export const voidSchema = z.object({
  action: z.literal("voidTransaction"),
  transactionId: z.string().min(1).max(128),
  reason: z.string().trim().min(3).max(300),
});

export const deleteTransactionSchema = z.object({
  action: z.literal("deleteTransaction"),
  transactionId: z.string().min(1).max(128),
  confirmation: z.literal("I am sure"),
});

export const voidInvoiceSchema = z.object({
  action: z.literal("voidInvoice"),
  invoiceId: z.string().min(1).max(128),
  reason: z.string().trim().min(3).max(300),
});

const vatSettlementFields = {
  paymentDate: date,
  periodFrom: date,
  periodTo: date,
  amountMinor: z.number().int().min(1).max(10_000_000_000),
  roundingMinor: rounding,
  reference: z.string().trim().max(120).default(""),
  note: z.string().trim().max(500).default(""),
};

export const vatSettlementSchema = z
  .object({ action: z.literal("createVatSettlement"), ...vatSettlementFields })
  .refine((value) => value.periodFrom <= value.periodTo, {
    path: ["periodTo"],
    message: "VAT period end must not be before its start.",
  });

export const updateVatSettlementSchema = z
  .object({
    action: z.literal("updateVatSettlement"),
    settlementId: z.string().min(1).max(128),
    ...vatSettlementFields,
  })
  .refine((value) => value.periodFrom <= value.periodTo, {
    path: ["periodTo"],
    message: "VAT period end must not be before its start.",
  });

export const reverseVatSettlementSchema = z.object({
  action: z.literal("reverseVatSettlement"),
  settlementId: z.string().min(1).max(128),
  reason: z.string().trim().min(3).max(300),
});

const bankTransactionFields = {
  date,
  /** Signed: money in is positive, money out negative. */
  amountMinor: z
    .number()
    .int()
    .min(-10_000_000_000)
    .max(10_000_000_000)
    .refine((value) => value !== 0),
  counterparty: z.string().trim().max(200).default(""),
  reference: z.string().trim().max(120).default(""),
  message: z.string().trim().max(300).default(""),
  note: z.string().trim().max(1_000).default(""),
};

export const bankTransactionSchema = z.object({
  action: z.literal("createBankTransaction"),
  ...bankTransactionFields,
});

export const updateBankTransactionSchema = z.object({
  action: z.literal("updateBankTransaction"),
  bankTransactionId: z.string().min(1).max(128),
  ...bankTransactionFields,
});

export const deleteBankTransactionSchema = z.object({
  action: z.literal("deleteBankTransaction"),
  bankTransactionId: z.string().min(1).max(128),
});

export const setBankTransactionIgnoredSchema = z.object({
  action: z.literal("setBankTransactionIgnored"),
  bankTransactionId: z.string().min(1).max(128),
  ignored: z.boolean(),
});

export const setBankTransactionLinksSchema = z.object({
  action: z.literal("setBankTransactionLinks"),
  bankTransactionId: z.string().min(1).max(128),
  transactionIds: z.array(z.string().min(1).max(128)).max(100),
});

export const bankImportSchema = z.object({
  csv: z.string().min(1).max(2_000_000),
  /** Which bank made the file; each bank lays out its CSV differently. */
  bank: z.enum(BANK_FORMATS).default("nordea"),
  commit: z.boolean(),
  /** Per row import key: import it, or remember it as skipped. */
  decisions: z
    .record(z.string().min(1).max(200), z.enum(["import", "skip"]))
    .default({}),
});

export const financeActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enableFinance") }),
  compensationSchema,
  setCompensationValidToSchema,
  customerSchema,
  updateCustomerSchema,
  categorySchema,
  updateCategorySchema,
  invoiceSchema,
  updateInvoiceSchema,
  generateInvoicePdfSchema,
  updateInvoiceLabelsSchema,
  previewInvoicePdfSchema,
  sendInvoiceSchema,
  articleSchema,
  updateArticleSchema,
  invoiceHoursSchema,
  paymentSchema,
  transactionSchema,
  updateTransactionSchema,
  copyExpensesSchema,
  voidSchema,
  deleteTransactionSchema,
  voidInvoiceSchema,
  vatSettlementSchema,
  updateVatSettlementSchema,
  reverseVatSettlementSchema,
  bankTransactionSchema,
  updateBankTransactionSchema,
  deleteBankTransactionSchema,
  setBankTransactionIgnoredSchema,
  setBankTransactionLinksSchema,
  generateSalaryRunSchema,
  updateSalarySlipSchema,
  setSalarySlipStatusSchema,
  generatePayslipsSchema,
  bookSalarySlipsSchema,
  reverseSalarySlipSchema,
  setSalarySlipTimeReportsSchema,
  removeSalarySlipSchema,
]);
