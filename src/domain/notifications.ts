import { can, type PermissionKey } from "@/domain/access/permissions";
import { formatSek } from "@/domain/finance/calculations";
import { formatPayslipMonth } from "@/domain/payslips";

export type NotificationKind =
  | "receiptSubmitted"
  | "receiptApproved"
  | "receiptRejected"
  | "payslipPublished"
  | "timesheetApproved"
  | "timesheetRejected"
  | "requestSubmitted"
  | "requestStatusChanged"
  | "assetHandoverIssued"
  | "assetHandoverAccepted";

export const EMAIL_NOTIFICATION_KINDS: NotificationKind[] = [
  "receiptSubmitted",
  "receiptApproved",
  "receiptRejected",
  "payslipPublished",
  "timesheetApproved",
  "timesheetRejected",
  "requestSubmitted",
  "requestStatusChanged",
  "assetHandoverIssued",
  "assetHandoverAccepted",
];

/** Emails to the organization's accounting contacts about finance records. */
export type AccountingEmailKind =
  "accountingTransaction" | "accountingInvoice" | "accountingVatSettlement";

export const ACCOUNTING_EMAIL_KINDS: AccountingEmailKind[] = [
  "accountingTransaction",
  "accountingInvoice",
  "accountingVatSettlement",
];

/** The email that sends a generated invoice to the customer. */
export type CustomerEmailKind = "customerInvoice";
export const CUSTOMER_EMAIL_KINDS: CustomerEmailKind[] = ["customerInvoice"];

/** Every email an admin can edit under Email templates. */
export type EmailTemplateKind =
  NotificationKind | AccountingEmailKind | CustomerEmailKind;
export const EMAIL_TEMPLATE_KINDS: EmailTemplateKind[] = [
  ...EMAIL_NOTIFICATION_KINDS,
  ...ACCOUNTING_EMAIL_KINDS,
  ...CUSTOMER_EMAIL_KINDS,
];

/** Every kind shown in the portal; only `NotificationKind`s are emailed. */
export type InAppNotificationKind = NotificationKind | "timesheetSubmitted";

export const IN_APP_NOTIFICATION_KINDS: InAppNotificationKind[] = [
  "receiptSubmitted",
  "receiptApproved",
  "receiptRejected",
  "payslipPublished",
  "timesheetSubmitted",
  "timesheetApproved",
  "timesheetRejected",
  "requestSubmitted",
  "requestStatusChanged",
  "assetHandoverIssued",
  "assetHandoverAccepted",
];

export function isEmailKind(
  kind: InAppNotificationKind,
): kind is NotificationKind {
  return kind !== "timesheetSubmitted";
}

/** Raw facts stored with a notification and rendered per reader locale. */
export type NotificationParams = {
  personName?: string;
  receiptName?: string;
  receiptDate?: string;
  amountMinor?: number;
  comment?: string;
  year?: number;
  month?: number;
  isoYear?: number;
  isoWeek?: number;
  requestTitle?: string;
  /** A `RequestType`, rendered per reader locale. */
  requestType?: string;
  /** A `RequestStatus`, rendered per reader locale. */
  requestStatus?: string;
  /** The equipment on a receipt, as one line. */
  assetNames?: string;
};

export type NotificationTopic =
  "receipts" | "payslips" | "timesheets" | "requests" | "assets";
export type NotificationLocale = "sv-SE" | "en-SE";
export type NotificationSettings = Record<NotificationTopic, boolean>;

export const NOTIFICATION_LOCALES: NotificationLocale[] = ["en-SE", "sv-SE"];

export const NOTIFICATION_TOPICS: NotificationTopic[] = [
  "receipts",
  "payslips",
  "timesheets",
  "requests",
  "assets",
];

export const notificationTopic: Record<NotificationKind, NotificationTopic> = {
  receiptSubmitted: "receipts",
  receiptApproved: "receipts",
  receiptRejected: "receipts",
  payslipPublished: "payslips",
  timesheetApproved: "timesheets",
  timesheetRejected: "timesheets",
  requestSubmitted: "requests",
  requestStatusChanged: "requests",
  assetHandoverIssued: "assets",
  assetHandoverAccepted: "assets",
};

/** Every notification type is on unless an admin has switched it off. */
export function notificationSettingsFrom(value: unknown): NotificationSettings {
  const stored =
    value && typeof value === "object"
      ? (value as Partial<Record<NotificationTopic, unknown>>)
      : {};
  return {
    receipts: stored.receipts !== false,
    payslips: stored.payslips !== false,
    timesheets: stored.timesheets !== false,
    requests: stored.requests !== false,
    assets: stored.assets !== false,
  };
}

/**
 * A person's choice per email type. Missing values mean "send".
 * `autoReminders` is set by an admin only: when off, the scheduled
 * missing-time-report reminder skips the person, but a manager or admin can
 * still send one by hand.
 */
export type EmailPreferences = Record<NotificationTopic, boolean> & {
  autoReminders: boolean;
};
export type EmailPreferenceKey = keyof EmailPreferences;

/** Every email preference an admin sets in the employee editor. */
export const EMAIL_PREFERENCE_KEYS: EmailPreferenceKey[] = [
  ...NOTIFICATION_TOPICS,
  "autoReminders",
];

export const defaultEmailPreferences: EmailPreferences = {
  receipts: true,
  payslips: true,
  timesheets: true,
  requests: true,
  assets: true,
  autoReminders: true,
};

export function emailPreferencesFrom(value: unknown): EmailPreferences {
  const stored =
    value && typeof value === "object"
      ? (value as Partial<Record<EmailPreferenceKey, unknown>>)
      : {};
  return {
    ...notificationSettingsFrom(value),
    autoReminders: stored.autoReminders !== false,
  };
}

/** Whether the scheduled reminder may email this person. */
export function receivesAutoReminders(user: Record<string, unknown>) {
  return emailPreferencesFrom(user.emailPreferences).autoReminders;
}

/** Email types that can actually reach this person, for the settings UI. */
export function relevantEmailTopics(user: {
  reportsTime: boolean;
  permissions: readonly PermissionKey[];
}): NotificationTopic[] {
  return NOTIFICATION_TOPICS.filter((topic) =>
    topic === "receipts"
      ? can(user, "documents.receipts.review") || can(user, "my.receipts")
      : topic === "requests"
        ? can(user, "documents.requests.review") || can(user, "my.requests")
        : topic === "assets"
          ? can(user, "assets.manage") || can(user, "my.assets")
          : topic === "payslips"
            ? can(user, "my.payslips")
            : user.reportsTime,
  );
}

export type NotificationValues = {
  recipientName: string;
  organizationName: string;
  link: string;
  personName?: string;
  receiptName?: string;
  receiptDate?: string;
  amount?: string;
  comment?: string;
  month?: string;
  week?: string;
  requestTitle?: string;
  requestType?: string;
  requestStatus?: string;
  assetNames?: string;
};

export type EmailTemplate = { subject: string; body: string };

const greeting: Record<NotificationLocale, string> = {
  "en-SE": "Hi {{recipientName}},",
  "sv-SE": "Hej {{recipientName}},",
};

const signOff: Record<NotificationLocale, string> = {
  "en-SE": [
    "Open the portal: {{link}}",
    "",
    "Best regards,",
    "{{organizationName}}",
  ].join("\n"),
  "sv-SE": [
    "Öppna portalen: {{link}}",
    "",
    "Vänliga hälsningar,",
    "{{organizationName}}",
  ].join("\n"),
};

function emailBody(locale: NotificationLocale, ...paragraphs: string[]) {
  return [greeting[locale], ...paragraphs, signOff[locale]].join("\n\n");
}

/** Accounting contacts cannot open the portal, so there is no link. */
const accountingSignOff: Record<NotificationLocale, string> = {
  "en-SE": "Best regards,\n{{organizationName}}",
  "sv-SE": "Vänliga hälsningar,\n{{organizationName}}",
};

function accountingBody(locale: NotificationLocale, intro: string) {
  return [
    greeting[locale],
    intro,
    "{{details}}",
    "{{files}}",
    accountingSignOff[locale],
  ].join("\n\n");
}

/** Built-in email texts, used until an admin saves their own version. */
export const defaultEmailTemplates: Record<
  NotificationLocale,
  Record<EmailTemplateKind, EmailTemplate>
> = {
  "en-SE": {
    receiptSubmitted: {
      subject: "Receipt waiting for approval: {{receiptName}}",
      body: emailBody(
        "en-SE",
        '{{personName}} has submitted the receipt "{{receiptName}}" dated {{receiptDate}} for {{amount}}. It is waiting for your approval.',
      ),
    },
    receiptApproved: {
      subject: "Your receipt was approved: {{receiptName}}",
      body: emailBody(
        "en-SE",
        'Your receipt "{{receiptName}}" dated {{receiptDate}} for {{amount}} has been approved.',
        "{{commentLine}}",
      ),
    },
    receiptRejected: {
      subject: "Your receipt was rejected: {{receiptName}}",
      body: emailBody(
        "en-SE",
        'Your receipt "{{receiptName}}" dated {{receiptDate}} for {{amount}} has been rejected.',
        "{{commentLine}}",
      ),
    },
    payslipPublished: {
      subject: "Your pay slip for {{month}} is available",
      body: emailBody(
        "en-SE",
        "Your pay slip for {{month}} is now available in the portal.",
      ),
    },
    timesheetApproved: {
      subject: "Your time report for {{week}} was approved",
      body: emailBody(
        "en-SE",
        "Your time report for {{week}} has been approved.",
      ),
    },
    timesheetRejected: {
      subject: "Your time report for {{week}} was rejected",
      body: emailBody(
        "en-SE",
        "Your time report for {{week}} has been rejected. Please correct it and submit it again.",
        "{{commentLine}}",
      ),
    },
    requestSubmitted: {
      subject: "New {{requestType}} request: {{requestTitle}}",
      body: emailBody(
        "en-SE",
        '{{personName}} has sent the {{requestType}} request "{{requestTitle}}" with an estimated cost of {{amount}}. It is waiting for your review.',
      ),
    },
    requestStatusChanged: {
      subject: "Request status: {{requestStatus}} – {{requestTitle}}",
      body: emailBody(
        "en-SE",
        'The status of your {{requestType}} request "{{requestTitle}}" is now: {{requestStatus}}.',
        "{{commentLine}}",
      ),
    },
    assetHandoverIssued: {
      subject: "Company equipment for you to accept: {{assetNames}}",
      body: emailBody(
        "en-SE",
        "{{personName}} has handed you company equipment: {{assetNames}}. Please open the receipt in the portal, check the details and accept it.",
      ),
    },
    assetHandoverAccepted: {
      subject: "Equipment receipt accepted: {{assetNames}}",
      body: emailBody(
        "en-SE",
        "{{personName}} has accepted the receipt for {{assetNames}}. The signed receipt is in the portal.",
      ),
    },
    accountingTransaction: {
      subject: "{{organizationName}}: {{type}} {{date}}, {{total}}",
      body: accountingBody(
        "en-SE",
        "Here are the details of an {{entity}} from {{date}} in {{organizationName}}'s books.",
      ),
    },
    accountingInvoice: {
      subject: "{{organizationName}}: invoice {{invoiceNumber}}, {{customer}}",
      body: accountingBody(
        "en-SE",
        "Here are the details of invoice {{invoiceNumber}} to {{customer}}.",
      ),
    },
    accountingVatSettlement: {
      subject: "{{organizationName}}: VAT payment {{period}}",
      body: accountingBody(
        "en-SE",
        "Here are the details of the VAT payment for {{period}}.",
      ),
    },
    customerInvoice: {
      subject: "Invoice {{invoiceNumber}} from {{organizationName}}",
      body: [
        greeting["en-SE"],
        "Attached is invoice {{invoiceNumber}} for {{total}}, due on {{dueDate}}.",
        "Please pay to {{paymentAccount}} and give the reference {{paymentReference}}.",
        accountingSignOff["en-SE"],
      ].join("\n\n"),
    },
  },
  "sv-SE": {
    receiptSubmitted: {
      subject: "Kvitto väntar på godkännande: {{receiptName}}",
      body: emailBody(
        "sv-SE",
        '{{personName}} har skickat kvittot "{{receiptName}}" daterat {{receiptDate}} på {{amount}}. Det väntar på ditt godkännande.',
      ),
    },
    receiptApproved: {
      subject: "Ditt kvitto har godkänts: {{receiptName}}",
      body: emailBody(
        "sv-SE",
        'Ditt kvitto "{{receiptName}}" daterat {{receiptDate}} på {{amount}} har godkänts.',
        "{{commentLine}}",
      ),
    },
    receiptRejected: {
      subject: "Ditt kvitto har avslagits: {{receiptName}}",
      body: emailBody(
        "sv-SE",
        'Ditt kvitto "{{receiptName}}" daterat {{receiptDate}} på {{amount}} har avslagits.',
        "{{commentLine}}",
      ),
    },
    payslipPublished: {
      subject: "Ditt lönebesked för {{month}} finns nu",
      body: emailBody(
        "sv-SE",
        "Ditt lönebesked för {{month}} finns nu i portalen.",
      ),
    },
    timesheetApproved: {
      subject: "Din tidrapport för {{week}} har godkänts",
      body: emailBody("sv-SE", "Din tidrapport för {{week}} har godkänts."),
    },
    timesheetRejected: {
      subject: "Din tidrapport för {{week}} har avslagits",
      body: emailBody(
        "sv-SE",
        "Din tidrapport för {{week}} har avslagits. Rätta den och skicka in den igen.",
        "{{commentLine}}",
      ),
    },
    requestSubmitted: {
      subject: "Ny förfrågan ({{requestType}}): {{requestTitle}}",
      body: emailBody(
        "sv-SE",
        '{{personName}} har skickat förfrågan "{{requestTitle}}" ({{requestType}}) med en uppskattad kostnad på {{amount}}. Den väntar på din granskning.',
      ),
    },
    requestStatusChanged: {
      subject: "Status för förfrågan: {{requestStatus}} – {{requestTitle}}",
      body: emailBody(
        "sv-SE",
        'Statusen för din förfrågan "{{requestTitle}}" ({{requestType}}) är nu: {{requestStatus}}.',
        "{{commentLine}}",
      ),
    },
    assetHandoverIssued: {
      subject: "Utrustning att kvittera: {{assetNames}}",
      body: emailBody(
        "sv-SE",
        "{{personName}} har lämnat ut företagsutrustning till dig: {{assetNames}}. Öppna kvittensen i portalen, kontrollera uppgifterna och godkänn den.",
      ),
    },
    assetHandoverAccepted: {
      subject: "Utrustningskvittens godkänd: {{assetNames}}",
      body: emailBody(
        "sv-SE",
        "{{personName}} har godkänt kvittensen för {{assetNames}}. Den signerade kvittensen finns i portalen.",
      ),
    },
    accountingTransaction: {
      subject: "{{organizationName}}: {{type}} {{date}}, {{total}}",
      body: accountingBody(
        "sv-SE",
        "Här är uppgifterna om en {{entity}} från {{date}} i {{organizationName}}s bokföring.",
      ),
    },
    accountingInvoice: {
      subject: "{{organizationName}}: faktura {{invoiceNumber}}, {{customer}}",
      body: accountingBody(
        "sv-SE",
        "Här är uppgifterna om faktura {{invoiceNumber}} till {{customer}}.",
      ),
    },
    accountingVatSettlement: {
      subject: "{{organizationName}}: momsbetalning {{period}}",
      body: accountingBody(
        "sv-SE",
        "Här är uppgifterna om momsbetalningen för {{period}}.",
      ),
    },
    customerInvoice: {
      subject: "Faktura {{invoiceNumber}} från {{organizationName}}",
      body: [
        greeting["sv-SE"],
        "Bifogat finns faktura {{invoiceNumber}} på {{total}} med förfallodatum {{dueDate}}.",
        "Betala till {{paymentAccount}} och ange referensen {{paymentReference}}.",
        accountingSignOff["sv-SE"],
      ].join("\n\n"),
    },
  },
};

const commonPlaceholders = ["recipientName", "organizationName", "link"];
const receiptPlaceholders = ["receiptName", "receiptDate", "amount"];
const commentPlaceholders = ["comment", "commentLine"];
const requestPlaceholders = ["requestTitle", "requestType"];

const accountingPlaceholders = [
  "recipientName",
  "organizationName",
  "details",
  "files",
];

/** Placeholders an admin can use in each email template. */
export const emailPlaceholders: Record<EmailTemplateKind, string[]> = {
  receiptSubmitted: [
    ...commonPlaceholders,
    "personName",
    ...receiptPlaceholders,
  ],
  receiptApproved: [
    ...commonPlaceholders,
    ...receiptPlaceholders,
    ...commentPlaceholders,
  ],
  receiptRejected: [
    ...commonPlaceholders,
    ...receiptPlaceholders,
    ...commentPlaceholders,
  ],
  payslipPublished: [...commonPlaceholders, "month"],
  timesheetApproved: [...commonPlaceholders, "week"],
  timesheetRejected: [...commonPlaceholders, "week", ...commentPlaceholders],
  requestSubmitted: [
    ...commonPlaceholders,
    "personName",
    ...requestPlaceholders,
    "amount",
  ],
  requestStatusChanged: [
    ...commonPlaceholders,
    ...requestPlaceholders,
    "requestStatus",
    ...commentPlaceholders,
  ],
  assetHandoverIssued: [...commonPlaceholders, "personName", "assetNames"],
  assetHandoverAccepted: [...commonPlaceholders, "personName", "assetNames"],
  accountingTransaction: [
    ...accountingPlaceholders,
    "type",
    "entity",
    "date",
    "category",
    "consultant",
    "netAmount",
    "vatAmount",
    "total",
  ],
  accountingInvoice: [
    ...accountingPlaceholders,
    "invoiceNumber",
    "customer",
    "consultant",
    "period",
    "issueDate",
    "dueDate",
    "total",
  ],
  accountingVatSettlement: [
    ...accountingPlaceholders,
    "period",
    "paymentDate",
    "amount",
    "reference",
  ],
  customerInvoice: [
    "recipientName",
    "organizationName",
    "customer",
    "invoiceNumber",
    "issueDate",
    "dueDate",
    "total",
    "paymentAccount",
    "bankgiro",
    "plusgiro",
    "paymentReference",
  ],
};

const commentLabel: Record<NotificationLocale, string> = {
  "en-SE": "Comment",
  "sv-SE": "Kommentar",
};

/**
 * Replaces `{{placeholder}}`s. Values are flattened to one line so user
 * text cannot add lines or headers, except the `multiline` keys, whose
 * values the portal builds itself line by line. Blank lines left by a
 * missing comment are collapsed.
 */
export function renderEmailTemplate(
  template: string,
  values: Record<string, string | undefined>,
  multiline: string[] = [],
) {
  return template
    .replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
      const value = values[key];
      if (value === undefined) return match;
      return multiline.includes(key) ? value : value.replace(/[\r\n]+/g, " ");
    })
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function notificationValuesFor(
  params: NotificationParams,
  locale: NotificationLocale,
) {
  return {
    personName: params.personName,
    receiptName: params.receiptName,
    receiptDate: params.receiptDate,
    comment: params.comment,
    amount:
      params.amountMinor === undefined
        ? undefined
        : formatSek(params.amountMinor, locale),
    month:
      params.year && params.month
        ? formatPayslipMonth(locale, params.year, params.month)
        : undefined,
    week:
      params.isoYear && params.isoWeek
        ? formatIsoWeek(locale, params.isoYear, params.isoWeek)
        : undefined,
    requestTitle: params.requestTitle,
    requestType: params.requestType
      ? (requestTypeLabels[locale][params.requestType] ?? params.requestType)
      : undefined,
    requestStatus: params.requestStatus
      ? (requestStatusLabels[locale][params.requestStatus] ??
        params.requestStatus)
      : undefined,
    assetNames: params.assetNames,
  };
}

/** Request words used inside emails, which are built without the catalogs. */
const requestTypeLabels: Record<NotificationLocale, Record<string, string>> = {
  "en-SE": {
    equipment: "equipment",
    education: "education",
    seminar: "seminar",
    travel: "travel",
  },
  "sv-SE": {
    equipment: "utrustning",
    education: "utbildning",
    seminar: "seminarium",
    travel: "resa",
  },
};

const requestStatusLabels: Record<
  NotificationLocale,
  Record<string, string>
> = {
  "en-SE": {
    requested: "requested",
    changes_requested: "changes requested",
    under_review: "under review",
    accepted: "accepted",
    rejected: "rejected",
    finalized: "finalized",
    withdrawn: "withdrawn",
  },
  "sv-SE": {
    requested: "begärd",
    changes_requested: "ändringar begärda",
    under_review: "under granskning",
    accepted: "godkänd",
    rejected: "avslagen",
    finalized: "slutförd",
    withdrawn: "återkallad",
  },
};

/** Fills `{placeholder}`s in the in-app notification texts. */
export function fill(
  template: string,
  values: Partial<Record<keyof NotificationValues, string | undefined>>,
) {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key as keyof NotificationValues];
    return value === undefined ? match : value.replace(/[\r\n]+/g, " ");
  });
}

export function notificationLocale(value: unknown): NotificationLocale {
  return value === "sv-SE" ? "sv-SE" : "en-SE";
}

export function formatIsoWeek(
  locale: NotificationLocale,
  isoYear: number,
  isoWeek: number,
) {
  const week = String(isoWeek).padStart(2, "0");
  return locale === "sv-SE"
    ? `vecka ${week} ${isoYear}`
    : `week ${week}, ${isoYear}`;
}

/**
 * Plain-text email in the recipient's language, using an admin's saved
 * template when there is one.
 */
export function buildNotification(
  kind: NotificationKind,
  locale: NotificationLocale,
  values: NotificationValues,
  custom?: Partial<EmailTemplate> | null,
) {
  const fallback = defaultEmailTemplates[locale][kind];
  const comment = values.comment?.trim() ?? "";
  const all: Record<string, string | undefined> = {
    ...values,
    comment,
    commentLine: comment ? `${commentLabel[locale]}: ${comment}` : "",
  };
  return {
    subject: renderEmailTemplate(custom?.subject || fallback.subject, all),
    text: renderEmailTemplate(custom?.body || fallback.body, all),
  };
}

/** Reads an admin's saved template for one kind and language, if any. */
export function customEmailTemplate(
  stored: unknown,
  kind: EmailTemplateKind,
  locale: NotificationLocale,
): EmailTemplate | null {
  const value = (
    stored as Record<string, Record<string, Partial<EmailTemplate>>> | undefined
  )?.[kind]?.[locale];
  return value?.subject && value?.body
    ? { subject: String(value.subject), body: String(value.body) }
    : null;
}

/**
 * An accounting email in the sender's language, using an admin's saved
 * template when there is one. `details` and `files` keep their line breaks;
 * every other value is one line. With `detailRows`, an HTML version is added
 * too, where `{{details}}` becomes a borderless label/value table.
 */
export function buildAccountingEmail(
  kind: AccountingEmailKind | CustomerEmailKind,
  locale: NotificationLocale,
  values: Record<string, string | undefined>,
  custom?: Partial<EmailTemplate> | null,
  detailRows?: Array<[string, string]>,
) {
  const fallback = defaultEmailTemplates[locale][kind];
  const body = custom?.body || fallback.body;
  const email = {
    subject: renderEmailTemplate(custom?.subject || fallback.subject, values),
    text: renderEmailTemplate(body, values, ["details", "files"]),
  };
  return detailRows
    ? { ...email, html: accountingHtml(body, values, detailRows) }
    : email;
}

/** Marks where the details table goes; private-use characters, stripped from values. */
const DETAILS_MARKER = "details";

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function detailsTable(rows: Array<[string, string]>) {
  const cells = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:2px 24px 2px 0;vertical-align:top;white-space:nowrap;color:#6b5a4a">${escapeHtml(
          label.replace(/[\r\n]+/g, " "),
        )}</td><td style="padding:2px 0;vertical-align:top">${escapeHtml(
          value.replace(/[\r\n]+/g, " "),
        )}</td></tr>`,
    )
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;border:0;margin:0 0 16px">${cells}</table>`;
}

/**
 * The HTML version of an accounting email: the same template, with each
 * paragraph as a `<p>` and `{{details}}` as a table. Template text and
 * values are escaped.
 */
function accountingHtml(
  body: string,
  values: Record<string, string | undefined>,
  rows: Array<[string, string]>,
) {
  const clean: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(values))
    clean[key] = value?.replace(//g, "");
  clean.details = `\n\n${DETAILS_MARKER}\n\n`;
  const text = renderEmailTemplate(body.replace(//g, ""), clean, [
    "details",
    "files",
  ]);
  const table = detailsTable(rows);
  const content = text
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph.trim() === DETAILS_MARKER
        ? table
        : `<p style="margin:0 0 16px">${escapeHtml(paragraph.trim())
            .split(DETAILS_MARKER)
            .join("")
            .replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
  return `<!DOCTYPE html><html><body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#2b2118">${content}</body></html>`;
}
