import "server-only";

import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { Storage } from "firebase-admin/storage";
import type { PermissionKey } from "@/domain/access/permissions";
import { reachesCompany } from "@/domain/access/groups";
import { reachOf } from "@/server/auth/reach";
import type { BankTransaction, PortalUser } from "@/domain/types";
import {
  BankCsvFormatError,
  parseBankCsv,
  type BankCsvError,
  type BankFormat,
  type BankCsvRow,
} from "@/domain/finance/bank-csv";
import {
  FinanceError,
  financeRecordReached,
  requireFinancePermission,
} from "@/server/services/finance-service";

const COLLECTION = "bankTransactions";
/** Rows one import may hold, as for the ledger import. */
export const MAX_BANK_IMPORT_ROWS = 500;
/** Ledger records one bank transaction may explain. */
export const MAX_BANK_LINKS = 100;

/** The bank account belongs to the company group. */
async function requireBankAccess(
  db: Firestore,
  actor: PortalUser,
  ...keys: PermissionKey[]
) {
  for (const key of keys) requireFinancePermission(actor, key);
  if (!reachesCompany(await reachOf(db, actor)))
    throw new FinanceError("forbidden", 403);
}

export function bankTransactionFrom(
  id: string,
  data: FirebaseFirestore.DocumentData,
): BankTransaction {
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return {
    id,
    organizationId: String(data.organizationId),
    date: String(data.date),
    amountMinor: Number(data.amountMinor ?? 0),
    currency: "SEK",
    counterparty: text(data.counterparty),
    reference: text(data.reference),
    details: text(data.details),
    message: text(data.message),
    bankNote: text(data.bankNote),
    balanceAfterMinor:
      typeof data.balanceAfterMinor === "number"
        ? data.balanceAfterMinor
        : null,
    note: text(data.note),
    source: data.source === "csv" ? "csv" : "manual",
    importKey: data.importKey ? String(data.importKey) : null,
    importJobId: data.importJobId ? String(data.importJobId) : null,
    status: data.status === "ignored" ? "ignored" : "active",
    linkedTransactionIds: Array.isArray(data.linkedTransactionIds)
      ? data.linkedTransactionIds.map(String)
      : [],
  };
}

/** The organization's bank transaction, or `bankTransactionMissing`. */
async function ownBankTransaction(
  read: (
    reference: FirebaseFirestore.DocumentReference,
  ) => Promise<FirebaseFirestore.DocumentSnapshot>,
  db: Firestore,
  actor: PortalUser,
  id: string,
) {
  const reference = db.collection(COLLECTION).doc(id);
  const snapshot = await read(reference);
  const data = snapshot.data();
  if (!snapshot.exists || data?.organizationId !== actor.organizationId)
    throw new FinanceError("bankTransactionMissing", 404);
  return { reference, bank: bankTransactionFrom(snapshot.id, data) };
}

function auditEntry(
  actor: PortalUser,
  action: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
) {
  return {
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action,
    entityType: "bankTransaction",
    entityId,
    timestamp: FieldValue.serverTimestamp(),
    metadata,
  };
}

type ManualBankInput = {
  date: string;
  amountMinor: number;
  counterparty: string;
  reference: string;
  message: string;
  note: string;
};

export async function createBankTransaction(
  db: Firestore,
  actor: PortalUser,
  input: ManualBankInput,
) {
  await requireBankAccess(db, actor, "finance.bank.add");
  if (input.amountMinor === 0) throw new FinanceError("invalidInput");
  const reference = db.collection(COLLECTION).doc();
  const batch = db.batch();
  batch.create(reference, {
    organizationId: actor.organizationId,
    ...input,
    currency: "SEK",
    details: "",
    bankNote: "",
    balanceAfterMinor: null,
    source: "manual",
    importKey: null,
    importJobId: null,
    status: "active",
    linkedTransactionIds: [],
    createdAt: FieldValue.serverTimestamp(),
    createdBy: actor.id,
  });
  batch.create(
    db.collection("auditLogs").doc(),
    auditEntry(actor, "bankTransaction.created", reference.id, {
      date: input.date,
      amountMinor: input.amountMinor,
    }),
  );
  await batch.commit();
  return reference.id;
}

/** Imported rows keep what the bank said; only the note can change. */
export async function updateBankTransaction(
  db: Firestore,
  actor: PortalUser,
  input: ManualBankInput & { bankTransactionId: string },
) {
  await requireBankAccess(db, actor, "finance.bank.edit");
  const { reference, bank } = await ownBankTransaction(
    (document) => document.get(),
    db,
    actor,
    input.bankTransactionId,
  );
  if (input.amountMinor === 0) throw new FinanceError("invalidInput");
  const changes =
    bank.source === "csv"
      ? { note: input.note }
      : {
          date: input.date,
          amountMinor: input.amountMinor,
          counterparty: input.counterparty,
          reference: input.reference,
          message: input.message,
          note: input.note,
        };
  const batch = db.batch();
  batch.update(reference, {
    ...changes,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: actor.id,
  });
  batch.create(
    db.collection("auditLogs").doc(),
    auditEntry(actor, "bankTransaction.updated", reference.id, {
      fields: Object.keys(changes),
    }),
  );
  await batch.commit();
}

/** Not part of the ledger, so it can go; its ledger records stay as they are. */
export async function deleteBankTransaction(
  db: Firestore,
  storage: Storage,
  actor: PortalUser,
  input: { bankTransactionId: string },
) {
  await requireBankAccess(db, actor, "finance.bank.delete");
  const { reference, bank } = await ownBankTransaction(
    (document) => document.get(),
    db,
    actor,
    input.bankTransactionId,
  );
  // Its files go with it.
  const attachments = await db
    .collection("financeAttachments")
    .where("organizationId", "==", actor.organizationId)
    .where("entityType", "==", "bankTransaction")
    .where("entityId", "==", reference.id)
    .get();
  const batch = db.batch();
  batch.delete(reference);
  for (const attachment of attachments.docs) batch.delete(attachment.ref);
  batch.create(
    db.collection("auditLogs").doc(),
    auditEntry(actor, "bankTransaction.deleted", reference.id, {
      attachments: attachments.size,
      date: bank.date,
      amountMinor: bank.amountMinor,
      source: bank.source,
      linkedTransactionIds: bank.linkedTransactionIds,
    }),
  );
  await batch.commit();
  await Promise.allSettled(
    attachments.docs.map((attachment) =>
      storage
        .bucket()
        .file(String(attachment.data().storagePath))
        .delete({ ignoreNotFound: true }),
    ),
  );
}

/** Skips a bank line (e.g. a transfer to savings) or takes it back. */
export async function setBankTransactionIgnored(
  db: Firestore,
  actor: PortalUser,
  input: { bankTransactionId: string; ignored: boolean },
) {
  await requireBankAccess(db, actor, "finance.bank.edit");
  const { reference, bank } = await ownBankTransaction(
    (document) => document.get(),
    db,
    actor,
    input.bankTransactionId,
  );
  if (input.ignored && bank.linkedTransactionIds.length)
    throw new FinanceError("bankTransactionLinked", 409);
  const batch = db.batch();
  batch.update(reference, {
    status: input.ignored ? "ignored" : "active",
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: actor.id,
  });
  batch.create(
    db.collection("auditLogs").doc(),
    auditEntry(
      actor,
      input.ignored ? "bankTransaction.ignored" : "bankTransaction.restored",
      reference.id,
    ),
  );
  await batch.commit();
}

/** An active bank transaction that new ledger records can be linked to. */
export async function linkableBankTransaction(
  db: Firestore,
  actor: PortalUser,
  bankTransactionId: string,
) {
  await requireBankAccess(
    db,
    actor,
    "finance.bank.edit",
    "finance.ledger.view",
  );
  const { bank } = await ownBankTransaction(
    (document) => document.get(),
    db,
    actor,
    bankTransactionId,
  );
  if (bank.status !== "active")
    throw new FinanceError("bankTransactionIgnored", 409);
  if (bank.linkedTransactionIds.length >= MAX_BANK_LINKS)
    throw new FinanceError("bankLinkLimit", 409);
  return bank;
}

/**
 * Sets which ledger records explain a bank transaction. A record explains at
 * most one bank transaction; the ledger itself is not changed.
 */
export async function setBankTransactionLinks(
  db: Firestore,
  actor: PortalUser,
  input: { bankTransactionId: string; transactionIds: string[] },
) {
  await requireBankAccess(
    db,
    actor,
    "finance.bank.edit",
    "finance.ledger.view",
  );
  const wanted = [...new Set(input.transactionIds)];
  if (wanted.length > MAX_BANK_LINKS)
    throw new FinanceError("bankLinkLimit", 409);
  const { bank } = await ownBankTransaction(
    (document) => document.get(),
    db,
    actor,
    input.bankTransactionId,
  );
  const added = wanted.filter((id) => !bank.linkedTransactionIds.includes(id));
  // Records the staff member's groups do not reach cannot be linked.
  for (const id of added) {
    const snapshot = await db.collection("financialTransactions").doc(id).get();
    const data = snapshot.data();
    if (
      !snapshot.exists ||
      data?.organizationId !== actor.organizationId ||
      !(await financeRecordReached(db, actor, "transaction", data))
    )
      throw new FinanceError("transactionMissing", 404);
  }
  await db.runTransaction(async (transaction) => {
    const { reference, bank: current } = await ownBankTransaction(
      (document) => transaction.get(document),
      db,
      actor,
      input.bankTransactionId,
    );
    if (current.status !== "active" && wanted.length)
      throw new FinanceError("bankTransactionIgnored", 409);
    const newIds = wanted.filter(
      (id) => !current.linkedTransactionIds.includes(id),
    );
    for (const id of newIds) {
      const record = await transaction.get(
        db.collection("financialTransactions").doc(id),
      );
      if (
        !record.exists ||
        record.data()?.organizationId !== actor.organizationId
      )
        throw new FinanceError("transactionMissing", 404);
      if (record.data()?.status === "reversal")
        throw new FinanceError("bankLinkReversal", 409);
    }
    for (let start = 0; start < newIds.length; start += 30) {
      const others = await transaction.get(
        db
          .collection(COLLECTION)
          .where("organizationId", "==", actor.organizationId)
          .where(
            "linkedTransactionIds",
            "array-contains-any",
            newIds.slice(start, start + 30),
          ),
      );
      if (others.docs.some((document) => document.id !== reference.id))
        throw new FinanceError("bankLinkConflict", 409);
    }
    transaction.update(reference, {
      linkedTransactionIds: wanted,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.id,
    });
    transaction.create(
      db.collection("auditLogs").doc(),
      auditEntry(actor, "bankTransaction.linksChanged", reference.id, {
        added: newIds,
        removed: current.linkedTransactionIds.filter(
          (id) => !wanted.includes(id),
        ),
      }),
    );
  });
}

/** Adds one ledger record, just created from the bank transaction's page. */
export async function linkNewTransactionToBank(
  db: Firestore,
  actor: PortalUser,
  bankTransactionId: string,
  transactionId: string,
) {
  const bank = await linkableBankTransaction(db, actor, bankTransactionId);
  await setBankTransactionLinks(db, actor, {
    bankTransactionId,
    transactionIds: [...bank.linkedTransactionIds, transactionId],
  });
}

export type BankImportRowState =
  "new" | "alreadyImported" | "previouslySkipped";

export type BankImportPreviewRow = Omit<BankCsvRow, "balanceAfterMinor"> & {
  balanceAfterMinor: number | null;
  state: BankImportRowState;
};

async function classifiedRows(
  db: Firestore,
  actor: PortalUser,
  csv: string,
  bank: BankFormat,
): Promise<{
  rows: Array<BankImportPreviewRow & { existingId: string | null }>;
  errors: BankCsvError[];
}> {
  let parsed: ReturnType<typeof parseBankCsv>;
  try {
    parsed = parseBankCsv(csv, bank);
  } catch (error) {
    if (error instanceof BankCsvFormatError) throw new FinanceError(error.code);
    throw error;
  }
  if (parsed.rows.length + parsed.errors.length > MAX_BANK_IMPORT_ROWS)
    throw new FinanceError("importTooLarge");
  const existing = await db
    .collection(COLLECTION)
    .where("organizationId", "==", actor.organizationId)
    .get();
  const byKey = new Map<string, { id: string; status: string }>();
  for (const document of existing.docs) {
    const key = document.data().importKey;
    if (key)
      byKey.set(String(key), {
        id: document.id,
        status: String(document.data().status),
      });
  }
  return {
    rows: parsed.rows.map((row) => {
      const match = byKey.get(row.importKey);
      return {
        ...row,
        existingId: match?.id ?? null,
        state: !match
          ? "new"
          : match.status === "ignored"
            ? "previouslySkipped"
            : "alreadyImported",
      };
    }),
    errors: parsed.errors,
  };
}

/** What importing the file would do, row by row; nothing is saved. */
export async function previewBankImport(
  db: Firestore,
  actor: PortalUser,
  csv: string,
  bank: BankFormat,
) {
  await requireBankAccess(db, actor, "finance.bank.import");
  const { rows, errors } = await classifiedRows(db, actor, csv, bank);
  return {
    rows: rows.map((row): BankImportPreviewRow => ({
      row: row.row,
      date: row.date,
      amountMinor: row.amountMinor,
      counterparty: row.counterparty,
      reference: row.reference,
      details: row.details,
      message: row.message,
      bankNote: row.bankNote,
      balanceAfterMinor: row.balanceAfterMinor,
      importKey: row.importKey,
      state: row.state,
    })),
    errors,
  };
}

/**
 * Saves the rows the user chose to import, and remembers the ones they
 * skipped so a later export of the same days does not offer them again.
 * Rows already imported, and rows with errors, are left alone.
 */
export async function commitBankImport(
  db: Firestore,
  actor: PortalUser,
  input: {
    csv: string;
    bank: BankFormat;
    decisions: Record<string, "import" | "skip">;
  },
) {
  await requireBankAccess(db, actor, "finance.bank.import");
  const { rows } = await classifiedRows(db, actor, input.csv, input.bank);
  const jobReference = db.collection("financeImportJobs").doc();
  const writes: Array<(batch: FirebaseFirestore.WriteBatch) => void> = [];
  let imported = 0;
  let skipped = 0;
  /** The saved bank transaction of each imported row, for adding files. */
  const ids: Record<string, string> = {};
  for (const row of rows) {
    const { existingId, state } = row;
    const decision = input.decisions[row.importKey];
    if (!decision || state === "alreadyImported") continue;
    if (state === "previouslySkipped") {
      if (decision !== "import") continue;
      imported += 1;
      ids[row.importKey] = existingId!;
      writes.push((batch) =>
        batch.update(db.collection(COLLECTION).doc(existingId!), {
          status: "active",
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: actor.id,
        }),
      );
      continue;
    }
    if (decision === "import") imported += 1;
    else skipped += 1;
    const reference = db.collection(COLLECTION).doc();
    if (decision === "import") ids[row.importKey] = reference.id;
    writes.push((batch) =>
      batch.create(reference, {
        organizationId: actor.organizationId,
        date: row.date,
        amountMinor: row.amountMinor,
        counterparty: row.counterparty,
        reference: row.reference,
        details: row.details,
        message: row.message,
        bankNote: row.bankNote,
        balanceAfterMinor: row.balanceAfterMinor,
        importKey: row.importKey,
        currency: "SEK",
        note: "",
        source: "csv",
        importJobId: jobReference.id,
        status: decision === "import" ? "active" : "ignored",
        linkedTransactionIds: [],
        createdAt: FieldValue.serverTimestamp(),
        createdBy: actor.id,
      }),
    );
  }
  writes.push((batch) => {
    batch.create(jobReference, {
      organizationId: actor.organizationId,
      kind: "bankTransactions",
      bank: input.bank,
      rowCount: rows.length,
      importedCount: imported,
      skippedCount: skipped,
      status: "completed",
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.id,
    });
    batch.create(db.collection("auditLogs").doc(), {
      ...auditEntry(actor, "bankImport.completed", jobReference.id, {
        rows: rows.length,
        imported,
        skipped,
      }),
      entityType: "financeImportJob",
    });
  });
  for (let start = 0; start < writes.length; start += 400) {
    const batch = db.batch();
    for (const write of writes.slice(start, start + 400)) write(batch);
    await batch.commit();
  }
  return { imported, skipped, ids };
}
