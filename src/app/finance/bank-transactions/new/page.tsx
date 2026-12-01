import Link from "next/link";
import { getTranslator } from "@/lib/localization/server";
import { bankPageContext } from "../data";
import { BankTransactionForm } from "../BankTransactionForm";

export default async function NewBankTransactionPage() {
  await bankPageContext("finance.bank.add");
  const t = await getTranslator();
  return (
    <>
      <div className="topbar">
        <div>
          <Link className="text-link" href="/finance/bank-transactions">
            ← {t("backToBankTransactions")}
          </Link>
          <h1>{t("bankAddButton")}</h1>
          <p className="muted page-description">{t("bankAddDescription")}</p>
        </div>
      </div>
      <section className="card">
        <BankTransactionForm />
      </section>
    </>
  );
}
