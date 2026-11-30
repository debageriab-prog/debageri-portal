import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@/domain/access/permissions";
import { getTranslator } from "@/lib/localization/server";
import {
  bankByLedgerId,
  bankPageContext,
  bankRowOf,
  bankTransactionsOf,
  ledgerOptions,
} from "../../data";
import { BankTransactionLinks } from "../../BankTransactionLinks";

export default async function BankTransactionLinksPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { actor, db, reach } = await bankPageContext(
    "finance.bank.edit",
    "finance.ledger.view",
  );
  const [banks, ledger] = await Promise.all([
    bankTransactionsOf(db, actor),
    ledgerOptions(db, actor, reach),
  ]);
  const bank = banks.find((candidate) => candidate.id === id);
  if (!bank) notFound();
  const linkedElsewhere = bankByLedgerId(
    banks.filter((candidate) => candidate.id !== bank.id),
  );
  const t = await getTranslator();
  return (
    <>
      <div className="topbar">
        <div>
          <Link className="text-link" href="/finance/bank-transactions">
            ← {t("backToBankTransactions")}
          </Link>
          <h1>{t("bankLinkRecords")}</h1>
          <p className="muted page-description">{t("bankLinkDescription")}</p>
        </div>
      </div>
      <BankTransactionLinks
        bank={bankRowOf(
          bank,
          new Map(ledger.map((record) => [record.id, record])),
        )}
        // Records already explaining another bank movement, and reversals,
        // cannot be picked.
        candidates={ledger.filter(
          (record) =>
            record.reached &&
            record.status === "posted" &&
            !record.reversedByTransactionId &&
            !linkedElsewhere.has(record.id),
        )}
        canCreate={can(actor, "finance.ledger.add")}
      />
    </>
  );
}
