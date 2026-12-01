import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslator } from "@/lib/localization/server";
import { bankPageContext, bankTransactionById } from "../../data";
import { can } from "@/domain/access/permissions";
import { BankTransactionForm } from "../../BankTransactionForm";
import { BankEditActions } from "../../BankEditActions";

export default async function EditBankTransactionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { actor, db } = await bankPageContext("finance.bank.edit");
  const bank = await bankTransactionById(db, actor, id);
  if (!bank) notFound();
  const t = await getTranslator();
  return (
    <>
      <div className="topbar">
        <div>
          <Link className="text-link" href="/finance/bank-transactions">
            ← {t("backToBankTransactions")}
          </Link>
          <h1>{t("bankEditTitle")}</h1>
          <p className="muted page-description">{t("bankEditDescription")}</p>
        </div>
      </div>
      <BankEditActions
        bankTransactionId={bank.id}
        status={bank.status}
        linkedCount={bank.linkedTransactionIds.length}
        canLink={
          can(actor, "finance.bank.edit") && can(actor, "finance.ledger.view")
        }
      />
      <section className="card">
        <BankTransactionForm bank={bank} />
      </section>
    </>
  );
}
