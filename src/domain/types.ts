import type { InvoiceLine } from "@/domain/finance/invoice-lines";
import type { PermissionKey } from "@/domain/access/permissions";
import type { AccessScope } from "@/domain/access/groups";

export type UserRole =
  "employee" | "consultant" | "manager" | "accountant" | "admin";
export type UserStatus = "active" | "inactive";
/**
 * `hybrid` pays a fixed monthly salary plus a share of invoices. `salaried` is
 * a monthly salary for staff the company pays who do not bill customers.
 */
export type CompensationModel = "flexible" | "fixed" | "hybrid" | "salaried";
export type FinanceDirection = "income" | "expense";
export type FinanceFunding = "company" | "consultant";
export type TimesheetStatus =
  "draft" | "submitted" | "approved" | "rejected" | "reopened";
export type TimeCategory =
  | "work"
  | "overtime"
  | "vacation"
  | "parental_leave"
  | "sick_leave"
  | "care_leave"
  | "unpaid_leave"
  | "compensatory_leave"
  | "holiday"
  | "other";

export interface PortalUser {
  id: string;
  organizationId: string;
  employeeNumber: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  managerId: string | null;
  reportsTime: boolean;
  employmentStartDate: string | null;
  employmentEndDate: string | null;
  reportingStartDate: string | null;
  timezone: "Europe/Stockholm";
  locale: "sv-SE" | "en-SE";
  compensationModel?: CompensationModel | null;
  /** Staff the company pays a salary; consultants are always paid. */
  paysSalary?: boolean;
  accessProfileId: string | null;
  permissions: PermissionKey[];
  /** Employee groups this person belongs to. */
  groupIds: string[];
  /** Whose records the company permissions reach; see `reachOf`. */
  accessScope: AccessScope;
  emailPreferences: Record<
    "receipts" | "payslips" | "timesheets" | "requests" | "assets",
    boolean
  >;
  /** The admin behind a read-only view of this user, when there is one. */
  impersonatedBy?: { id: string; displayName: string };
}

export interface ContractDocument {
  id: string;
  organizationId: string;
  name: string;
  documentDate: string;
  validTo: string | null;
  ownerType: "company" | "consultant";
  consultantId: string | null;
  consultantName: string | null;
  visibleToConsultant: boolean;
  confidential: boolean;
  createdBy: string;
}

export interface Payslip {
  id: string;
  organizationId: string;
  userId: string;
  userName: string;
  period: string;
  year: number;
  month: number;
  fileName: string;
  contentType: string;
  size: number;
  storagePath: string;
  createdBy: string;
}

export interface CompensationAgreement {
  id: string;
  organizationId: string;
  userId: string;
  model: CompensationModel;
  validFrom: string;
  validTo: string | null;
  shareBps: number;
  fixedMonthlySalaryMinor: number | null;
  /** The monthly salary a flexible consultant asks for, paid from their balance. */
  requestedMonthlySalaryMinor: number | null;
}

export interface FinanceCategory {
  id: string;
  organizationId: string;
  code: string;
  name: { sv: string; en: string };
  direction: FinanceDirection;
  active: boolean;
}

export interface FinanceCustomer {
  id: string;
  organizationId: string;
  name: string;
  contactPerson: string;
  financeEmail: string;
  /** Gets a hidden copy of every email sent to the finance email. */
  financeBccEmail?: string;
  /** Invoice details; blank on customers added before invoice generation. */
  customerNumber?: string;
  orgNumber?: string;
  vatNumber?: string;
  addressLine?: string;
  postalCode?: string;
  city?: string;
  country?: string;
  defaultYourReference?: string;
  paymentTermsDays?: number | null;
  invoiceLocale?: "sv-SE" | "en-SE";
}

export interface Invoice {
  id: string;
  organizationId: string;
  invoiceNumber: string;
  consultantId: string | null;
  customerId: string;
  customerName: string;
  customerContactPerson: string;
  customerFinanceEmail: string;
  issueDate: string;
  dueDate: string;
  /** Optional service period; missing on older invoices. */
  periodFrom?: string | null;
  periodTo?: string | null;
  paidDate: string | null;
  status: "issued" | "paid" | "void";
  currency: "SEK";
  netMinor: number;
  vatRateBps: number;
  vatMinor: number;
  grossMinor: number;
  compensationModel: CompensationModel | null;
  shareBps: number;
  visibleDescription: string;
  internalNote: string;
  incomeTransactionIds?: string[];
  roundingMinor?: number;
  /** Invoice rows; missing on invoices recorded with one amount. */
  lines?: InvoiceLine[];
  /** Made with the invoice generator; missing (false) on older invoices. */
  useGenerator?: boolean;
  ourReference?: string;
  yourReference?: string;
  invoiceText?: string;
  ocrReference?: string | null;
  /** Generated PDF in Storage, and when it was emailed to the customer. */
  pdfStoragePath?: string | null;
  pdfGeneratedAt?: string | null;
  sentAt?: string | null;
  sentTo?: string | null;
}

export interface FinancialTransaction {
  id: string;
  organizationId: string;
  direction: FinanceDirection;
  categoryId: string;
  consultantId: string | null;
  invoiceId: string | null;
  invoiceAllocation?: "company_share" | "consultant_share" | null;
  date: string;
  currency: "SEK";
  netMinor: number;
  vatRateBps: number;
  vatMinor: number;
  /** Öresavrundning, included in `grossMinor`; missing on older entries. */
  roundingMinor?: number;
  grossMinor: number;
  funding: FinanceFunding | null;
  consultantBalanceDeltaMinor: number;
  visibleDescription: string;
  internalNote: string;
  status: "posted" | "reversal";
  reversesTransactionId: string | null;
  reversedByTransactionId: string | null;
  importKey: string | null;
}

/**
 * A real movement on the company's bank account, kept only to reconcile it
 * with the ledger. It never counts toward the overview, balances or VAT.
 */
export interface BankTransaction {
  id: string;
  organizationId: string;
  date: string;
  /** Signed: money in is positive, money out negative. */
  amountMinor: number;
  currency: "SEK";
  counterparty: string;
  reference: string;
  details: string;
  message: string;
  /** The bank's own notes column. */
  bankNote: string;
  balanceAfterMinor: number | null;
  /** The portal user's note. */
  note: string;
  source: "manual" | "csv";
  importKey: string | null;
  importJobId: string | null;
  /** Ignored rows are skipped bank lines, kept so re-imports skip them. */
  status: "active" | "ignored";
  /** Ledger records (financialTransactions) that explain this movement. */
  linkedTransactionIds: string[];
}

export interface VatSettlement {
  id: string;
  organizationId: string;
  paymentDate: string;
  periodFrom: string;
  periodTo: string;
  amountMinor: number;
  reference: string;
  note: string;
  status: "active" | "reversed";
  reversalReason: string | null;
}

export interface TimeCode {
  id: string;
  organizationId: string;
  code: string;
  name: { sv: string; en: string };
  category: TimeCategory;
  requiresComment: boolean;
  countsAsWorkedTime: boolean;
  countsTowardExpectedTime: boolean;
  employeeCanSelect: boolean;
  assignedUserId?: string | null;
  active: boolean;
  validFrom: string;
  validTo: string | null;
  sortOrder: number;
  hourlyRate?: number;
}

export interface TimeCodeSnapshot {
  code: string;
  name: string;
  category: TimeCategory;
  countsAsWorkedTime: boolean;
  countsTowardExpectedTime: boolean;
  hourlyRate?: number;
}

export interface TimeEntry {
  id: string;
  organizationId: string;
  timesheetId: string;
  userId: string;
  date: string;
  isoYear: number;
  isoWeek: number;
  part?: number;
  partCount?: number;
  year: number;
  month: number;
  timeCodeId: string;
  timeCodeSnapshot: TimeCodeSnapshot;
  minutes: number;
  comment: string | null;
  projectId: string | null;
}

export interface TimesheetTotals {
  expectedMinutes: number;
  reportedMinutes: number;
  workedMinutes: number;
  absenceMinutes: number;
}

export interface Timesheet extends TimesheetTotals {
  id: string;
  organizationId: string;
  userId: string;
  managerId: string | null;
  isoYear: number;
  isoWeek: number;
  part?: number;
  partCount?: number;
  periodStart: string;
  periodEnd: string;
  status: TimesheetStatus;
  rejectionReason: string | null;
  version: number;
}

export interface ApprovalEvent {
  organizationId: string;
  timesheetId: string;
  userId: string;
  action: "submitted" | "approved" | "rejected" | "reopened" | "resubmitted";
  fromStatus: TimesheetStatus;
  toStatus: TimesheetStatus;
  comment: string | null;
  performedBy: string;
  timesheetVersion: number;
}
