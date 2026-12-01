import "server-only";

import { redirect } from "next/navigation";
import type { Firestore } from "firebase-admin/firestore";
import { can, type PermissionKey } from "@/domain/access/permissions";
import { reachesCompany, type Reach } from "@/domain/access/groups";
import { reachesTransaction } from "@/domain/finance/reach";
import {
  bankMatchStatus,
  type BankLinkedRecord,
  type BankMatchStatus,
} from "@/domain/finance/bank-csv";
import type { BankTransaction, PortalUser } from "@/domain/types";
import { getAdminServices } from "@/lib/firebase/admin";
import { reachOf } from "@/server/auth/reach";
import { verifySession } from "@/server/auth/session";
import { bankTransactionFrom } from "@/server/services/bank-transaction-service";

/** An income or expense record as the bank pages show and link it. */
export type LedgerOption = {
  id: string;
  date: string;
  direction: "income" | "expense";
  grossMinor: number;
  status: "posted" | "reversal";
  reversedByTransactionId: string | null;
  categoryName: { en: string; sv: string } | null;
  ownerName: string;
  description: string;
  /**
   * Whether the staff member's groups reach the record. Others still count
   * toward a bank transaction they explain but show no details.
   */
  reached: boolean;
};

export type BankAttachment = { id: string; name: string; contentType: string };

export type BankRow = BankTransaction & {
  linked: LedgerOption[];
  attachments: BankAttachment[];
  linkedMinor: number;
  differenceMinor: number;
  matchStatus: BankMatchStatus | "skipped";
};

/**
 * The signed-in staff member with `permission`. The bank account belongs to
 * the company, so the company group is needed too.
 */
export async function bankPageContext(...permissions: PermissionKey[]) {
  const actor = await verifySession();
  if (!actor) redirect("/auth/login");
  if (!permissions.every((permission) => can(actor, permission)))
    redirect("/unauthorized");
  const { db } = getAdminServices();
  const reach = await reachOf(db, actor);
  if (!reachesCompany(reach)) redirect("/unauthorized");
  return { actor, db, reach };
}

/** Income and expense records, with whether the staff member reaches each. */
export async function ledgerOptions(
  db: Firestore,
  actor: PortalUser,
  reach: Reach,
): Promise<LedgerOption[]> {
  const scoped = (collection: string) =>
    db
      .collection(collection)
      .where("organizationId", "==", actor.organizationId)
      .get();
  const [transactions, categories, users, invoices] = await Promise.all([
    scoped("financialTransactions"),
    scoped("financeCategories"),
    scoped("users"),
    scoped("invoices"),
  ]);
  const categoryNames = new Map(
    categories.docs.map((document) => [
      document.id,
      document.data().name as { en: string; sv: string },
    ]),
  );
  const userNames = new Map(
    users.docs.map((document) => [
      document.id,
      String(document.data().displayName ?? ""),
    ]),
  );
  const invoiceConsultants = new Map(
    invoices.docs.map((document) => [
      document.id,
      (document.data().consultantId as string | null) ?? null,
    ]),
  );
  return transactions.docs
    .flatMap((document) => {
      const data = document.data();
      const invoiceConsultantId = data.invoiceId
        ? (invoiceConsultants.get(String(data.invoiceId)) ?? null)
        : null;
      const owner = {
        consultantId: data.consultantId ?? null,
        employeeId: data.employeeId ?? null,
        invoiceConsultantId,
      };
      const reached = reachesTransaction(reach, owner);
      const ownerId =
        owner.consultantId || owner.employeeId || owner.invoiceConsultantId;
      return [
        {
          id: document.id,
          date: String(data.date),
          direction: data.direction === "income" ? "income" : "expense",
          grossMinor: Number(data.grossMinor ?? 0),
          status: data.status === "reversal" ? "reversal" : "posted",
          reversedByTransactionId: data.reversedByTransactionId ?? null,
          categoryName: reached
            ? (categoryNames.get(String(data.categoryId)) ?? null)
            : null,
          ownerName: reached && ownerId ? (userNames.get(ownerId) ?? "") : "",
          description: reached
            ? String(data.visibleDescription || data.internalNote || "")
            : "",
          reached,
        } satisfies LedgerOption,
      ];
    })
    .sort((left, right) => right.date.localeCompare(left.date));
}

export async function bankTransactionsOf(db: Firestore, actor: PortalUser) {
  const snapshot = await db
    .collection("bankTransactions")
    .where("organizationId", "==", actor.organizationId)
    .get();
  return snapshot.docs
    .map((document) => bankTransactionFrom(document.id, document.data()))
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) ||
        left.amountMinor - right.amountMinor,
    );
}

/** The files of each bank transaction, by bank transaction id. */
export async function bankAttachmentsOf(db: Firestore, actor: PortalUser) {
  const snapshot = await db
    .collection("financeAttachments")
    .where("organizationId", "==", actor.organizationId)
    .where("entityType", "==", "bankTransaction")
    .get();
  const byBank = new Map<string, BankAttachment[]>();
  for (const document of snapshot.docs) {
    const data = document.data();
    const list = byBank.get(String(data.entityId)) ?? [];
    list.push({
      id: document.id,
      name: String(data.name),
      contentType: String(data.contentType),
    });
    byBank.set(String(data.entityId), list);
  }
  return byBank;
}

/** A bank transaction with its linked records and how far they explain it. */
export function bankRowOf(
  bank: BankTransaction,
  ledger: ReadonlyMap<string, LedgerOption>,
  attachments: ReadonlyMap<string, BankAttachment[]> = new Map(),
): BankRow {
  const linked = bank.linkedTransactionIds.flatMap((id) => {
    const record = ledger.get(id);
    return record ? [record] : [];
  });
  const match = bankMatchStatus(bank.amountMinor, linked);
  return {
    ...bank,
    linked,
    attachments: attachments.get(bank.id) ?? [],
    linkedMinor: match.linkedMinor,
    differenceMinor: match.differenceMinor,
    matchStatus: bank.status === "ignored" ? "skipped" : match.status,
  };
}

/** A bank transaction of the organization, or null. */
export async function bankTransactionById(
  db: Firestore,
  actor: PortalUser,
  id: string,
) {
  const snapshot = await db.collection("bankTransactions").doc(id).get();
  const data = snapshot.data();
  if (!snapshot.exists || data?.organizationId !== actor.organizationId)
    return null;
  return bankTransactionFrom(snapshot.id, data);
}

/** Links each ledger record to the bank transaction that explains it. */
export function bankByLedgerId(banks: readonly BankTransaction[]) {
  const map = new Map<string, BankTransaction>();
  for (const bank of banks)
    for (const id of bank.linkedTransactionIds) map.set(id, bank);
  return map;
}

/** The ledger records linked to a bank transaction, as matching needs them. */
export async function bankTransactionLinkedRecords(
  db: Firestore,
  bank: BankTransaction,
): Promise<BankLinkedRecord[]> {
  if (!bank.linkedTransactionIds.length) return [];
  const snapshots = await db.getAll(
    ...bank.linkedTransactionIds.map((id) =>
      db.collection("financialTransactions").doc(id),
    ),
  );
  return snapshots.flatMap((snapshot) => {
    const data = snapshot.data();
    if (!snapshot.exists || data?.organizationId !== bank.organizationId)
      return [];
    return [
      {
        direction: data.direction === "income" ? "income" : "expense",
        grossMinor: Number(data.grossMinor ?? 0),
        status: data.status === "reversal" ? "reversal" : "posted",
        reversedByTransactionId: data.reversedByTransactionId ?? null,
      } satisfies BankLinkedRecord,
    ];
  });
}
