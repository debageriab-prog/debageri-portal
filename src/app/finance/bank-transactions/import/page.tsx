import Link from "next/link";
import { getTranslator } from "@/lib/localization/server";
import { bankPageContext } from "../data";
import { BankImport } from "../BankImport";

export default async function BankImportPage() {
  await bankPageContext("finance.bank.import");
  const t = await getTranslator();
  return (
    <>
      <div className="topbar">
        <div>
          <Link className="text-link" href="/finance/bank-transactions">
            ← {t("backToBankTransactions")}
          </Link>
          <h1>{t("bankImportTitle")}</h1>
          <p className="muted page-description">{t("bankImportDescription")}</p>
        </div>
      </div>
      <BankImport />
    </>
  );
}
