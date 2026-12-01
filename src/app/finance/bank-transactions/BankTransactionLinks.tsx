"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/components/localization/LocaleProvider";
import { ActionIcon } from "@/components/ui/ActionIcon";
import { DateInput } from "@/components/ui/DateInput";
import { formatSek } from "@/domain/finance/calculations";
import {
  bankMatchStatus,
  bankTransactionText,
} from "@/domain/finance/bank-csv";
import { appCheckFetch } from "@/lib/firebase/client";
import type { MessageKey } from "@/lib/localization/messages";
import type { BankRow, LedgerOption } from "./data";
import { BankAmount, BankStatusTag } from "./BankTransactionList";
import { LedgerRecordTable } from "./LedgerRecordTable";

const MAX_LINKS = 100;

function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function BankTransactionLinks({
  bank,
  candidates,
  canCreate,
}: {
  bank: BankRow;
  /** Records that may be linked: posted, reached, not linked elsewhere. */
  candidates: LedgerOption[];
  canCreate: boolean;
}) {
  const { t, locale } = useLocale();
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(bank.linkedTransactionIds);
  // Records can be dated well before the payment, e.g. last month's salary tax.
  const [from, setFrom] = useState(shiftDate(bank.date, -60));
  const [to, setTo] = useState(shiftDate(bank.date, 15));
  const [direction, setDirection] = useState<"all" | "income" | "expense">(
    bank.amountMinor > 0 ? "income" : "expense",
  );
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const recordsById = useMemo(
    () =>
      new Map(
        [...bank.linked, ...candidates].map((record) => [record.id, record]),
      ),
    [bank.linked, candidates],
  );
  const selectedSet = new Set(selected);
  const linkedRecords = selected.flatMap((id) => {
    const record = recordsById.get(id);
    return record ? [record] : [];
  });
  const match = bankMatchStatus(bank.amountMinor, linkedRecords);
  const dirty =
    selected.length !== bank.linkedTransactionIds.length ||
    selected.some((id) => !bank.linkedTransactionIds.includes(id));
  const language = locale === "sv-SE" ? "sv" : "en";
  const query = search.trim().toLowerCase();
  const found = candidates.filter(
    (record) =>
      !selectedSet.has(record.id) &&
      (direction === "all" || record.direction === direction) &&
      (!from || record.date >= from) &&
      (!to || record.date <= to) &&
      (!query ||
        [
          record.description,
          record.ownerName,
          record.categoryName?.[language] ?? "",
          (record.grossMinor / 100).toFixed(2),
        ].some((value) => value.toLowerCase().includes(query))),
  );

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : current.length < MAX_LINKS
          ? [...current, id]
          : current,
    );
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await appCheckFetch("/api/finance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "setBankTransactionLinks",
          bankTransactionId: bank.id,
          transactionIds: selected,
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
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError(t("serverUnavailable"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const createHref = `/finance/transactions/new?bankTransactionId=${encodeURIComponent(bank.id)}`;

  return (
    <>
      <section className="card bank-link-summary">
        <div>
          <span className="muted">{bank.date}</span>
          <strong>{bankTransactionText(bank) || "—"}</strong>
          {bank.reference && <span className="muted">{bank.reference}</span>}
        </div>
        <div className="transaction-amount-summary">
          <div>
            <span>{t("bankAmount")}</span>
            <strong>
              <BankAmount amountMinor={bank.amountMinor} />
            </strong>
          </div>
          <div>
            <span>{t("bankLinkedTotal")}</span>
            <strong>{formatSek(match.linkedMinor, locale)}</strong>
          </div>
          <div>
            <span>{t("bankDifference")}</span>
            <strong>{formatSek(match.differenceMinor, locale)}</strong>
          </div>
          <div>
            <span>{t("status")}</span>
            <strong>
              <BankStatusTag status={match.status} />
            </strong>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="section-heading">
          <h2>{t("bankLinkedRecords")}</h2>
        </div>
        {linkedRecords.length === 0 ? (
          <p className="muted">{t("bankNoLinkedRecords")}</p>
        ) : (
          <LedgerRecordTable
            records={linkedRecords}
            action={(record) => (
              <button
                className="table-action table-action-danger icon-action"
                type="button"
                aria-label={t("bankUnlink")}
                title={t("bankUnlink")}
                onClick={() => toggle(record.id)}
              >
                <ActionIcon type="delete" />
              </button>
            )}
          />
        )}
        {dirty && (
          <p className="notice notice-warning">{t("bankUnsavedLinks")}</p>
        )}
        {error && (
          <p className="notice notice-error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button
            className="button"
            type="button"
            disabled={busy || !dirty}
            onClick={() => void save()}
          >
            {busy ? t("saving") : t("bankSaveLinks")}
          </button>
          {canCreate && (
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={async () => {
                // Keep picked records before leaving to create a new one.
                if (dirty && !(await save())) return;
                router.push(createHref);
              }}
            >
              {t("bankCreateRecord")}
            </button>
          )}
        </div>
      </section>

      <section className="card">
        <div className="section-heading">
          <h2>{t("bankFindRecords")}</h2>
        </div>
        <div className="finance-filter-bar finance-filter-bar-wide">
          <label>
            {t("type")}
            <select
              className="field"
              value={direction}
              onChange={(event) =>
                setDirection(event.target.value as typeof direction)
              }
            >
              <option value="all">{t("bankBothTypes")}</option>
              <option value="income">{t("income")}</option>
              <option value="expense">{t("expense")}</option>
            </select>
          </label>
          <label>
            {t("bankFromDate")}
            <DateInput
              className="field"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label>
            {t("bankToDate")}
            <DateInput
              className="field"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
          <label>
            {t("searchTransactions")}
            <input
              className="field"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        </div>
        {found.length === 0 ? (
          <p className="muted">{t("bankNoCandidates")}</p>
        ) : (
          <LedgerRecordTable
            records={found}
            selected={selectedSet}
            onToggle={toggle}
          />
        )}
      </section>
    </>
  );
}
