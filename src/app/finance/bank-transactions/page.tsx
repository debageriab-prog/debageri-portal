import Link from "next/link";
import { can } from "@/domain/access/permissions";
import { getTranslator } from "@/lib/localization/server";
import {
  bankAttachmentsOf,
  bankPageContext,
  bankRowOf,
  bankTransactionsOf,
  ledgerOptions,
} from "./data";
import { BankTransactionList } from "./BankTransactionList";

export default async function BankTransactionsPage() {
  const { actor, db, reach } = await bankPageContext("finance.bank.view");
  const t = await getTranslator();
  const [banks, ledger, attachments] = await Promise.all([
    bankTransactionsOf(db, actor),
    ledgerOptions(db, actor, reach),
    bankAttachmentsOf(db, actor),
  ]);
  const ledgerById = new Map(ledger.map((record) => [record.id, record]));
  const canLink =
    can(actor, "finance.bank.edit") && can(actor, "finance.ledger.view");
  return (
    <>
      <div className="topbar">
        <div>
          <div className="eyebrow">{t("finance")}</div>
          <h1>{t("bankTransactions")}</h1>
          <p className="muted page-description">
            {t("bankTransactionsDescription")}
          </p>
        </div>
        <div className="actions">
          {can(actor, "finance.bank.import") && (
            <Link
              className="button secondary"
              href="/finance/bank-transactions/import"
            >
              {t("bankImportButton")}
            </Link>
          )}
          {can(actor, "finance.bank.add") && (
            <Link className="button" href="/finance/bank-transactions/new">
              {t("bankAddButton")}
            </Link>
          )}
        </div>
      </div>
      <BankTransactionList
        rows={banks.map((bank) => bankRowOf(bank, ledgerById, attachments))}
        canEdit={can(actor, "finance.bank.edit")}
        canDelete={can(actor, "finance.bank.delete")}
        canLink={canLink}
      />
    </>
  );
}
