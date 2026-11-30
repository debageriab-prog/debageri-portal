"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { DateInput } from "@/components/ui/DateInput";
import { InfoTip } from "@/components/ui/InfoTip";
import { useLocale } from "@/components/localization/LocaleProvider";
import { formatSek, parseSek } from "@/domain/finance/calculations";
import type { BankTransaction } from "@/domain/types";
import { appCheckFetch } from "@/lib/firebase/client";
import type { MessageKey } from "@/lib/localization/messages";

export function BankTransactionForm({
  bank,
}: {
  /** The bank transaction being edited; a new one when missing. */
  bank?: BankTransaction;
}) {
  const { t, locale } = useLocale();
  const router = useRouter();
  // Imported rows keep what the bank said.
  const fromBank = bank?.source === "csv";
  const [date, setDate] = useState(
    bank?.date ?? new Date().toISOString().slice(0, 10),
  );
  const [direction, setDirection] = useState<"" | "income" | "expense">(
    bank ? (bank.amountMinor > 0 ? "income" : "expense") : "",
  );
  const [amount, setAmount] = useState(
    bank ? (Math.abs(bank.amountMinor) / 100).toFixed(2) : "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    let amountMinor: number;
    try {
      amountMinor = parseSek(amount);
    } catch {
      setError(t("financeError_invalidInput"));
      return;
    }
    if (!direction || amountMinor === 0) {
      setError(t("financeError_invalidInput"));
      return;
    }
    setBusy(true);
    try {
      const response = await appCheckFetch("/api/finance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: bank ? "updateBankTransaction" : "createBankTransaction",
          ...(bank ? { bankTransactionId: bank.id } : {}),
          date,
          amountMinor: direction === "income" ? amountMinor : -amountMinor,
          counterparty: form.get("counterparty") ?? bank?.counterparty ?? "",
          reference: form.get("reference") ?? bank?.reference ?? "",
          message: form.get("message") ?? bank?.message ?? "",
          note: form.get("note") ?? "",
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setError(
          t(
            `financeError_${result.error ?? "financeOperationFailed"}` as MessageKey,
          ),
        );
        return;
      }
      router.push("/finance/bank-transactions");
      router.refresh();
    } catch {
      setError(t("serverUnavailable"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={save}>
      {fromBank && (
        <p className="form-wide notice">{t("bankImportedReadOnly")}</p>
      )}
      <label>
        {t("date")}
        <DateInput
          className="field"
          name="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          disabled={fromBank}
          required
        />
      </label>
      <label>
        {t("type")}
        <select
          className="field"
          value={direction}
          onChange={(event) =>
            setDirection(event.target.value as "income" | "expense")
          }
          disabled={fromBank}
          required
        >
          <option value="">{t("select")}</option>
          <option value="income">{t("bankMoneyIn")}</option>
          <option value="expense">{t("bankMoneyOut")}</option>
        </select>
      </label>
      <label>
        {t("amount")}
        <input
          className="field"
          inputMode="decimal"
          // Read-only bank amounts are shown the way the rest of the page shows money.
          value={
            fromBank && bank
              ? formatSek(Math.abs(bank.amountMinor), locale)
              : amount
          }
          onChange={(event) => setAmount(event.target.value)}
          disabled={fromBank}
          required
        />
      </label>
      <label>
        {t("bankCounterparty")}
        <input
          className="field"
          name="counterparty"
          defaultValue={bank?.counterparty ?? ""}
          maxLength={200}
          disabled={fromBank}
        />
      </label>
      <label>
        {t("paymentReference")}
        <input
          className="field"
          name="reference"
          defaultValue={bank?.reference ?? ""}
          maxLength={120}
          disabled={fromBank}
        />
      </label>
      <label>
        {t("bankMessage")}
        <input
          className="field"
          name="message"
          defaultValue={bank?.message ?? ""}
          maxLength={300}
          disabled={fromBank}
        />
      </label>
      <label className="form-wide">
        {t("internalNote")} <InfoTip text={t("bankNoteTip")} />
        <textarea
          className="field"
          name="note"
          rows={3}
          defaultValue={bank?.note ?? ""}
          maxLength={1_000}
        />
      </label>
      {error && (
        <p className="form-wide notice notice-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-wide actions">
        <button className="button" disabled={busy}>
          {busy ? t("saving") : t("bankSave")}
        </button>
      </div>
    </form>
  );
}
