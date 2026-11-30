"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/components/localization/LocaleProvider";
import { ActionIcon } from "@/components/ui/ActionIcon";
import { MonthStepper } from "@/components/ui/MonthStepper";
import {
  ExpenseMinusIcon,
  IncomePlusIcon,
} from "@/components/ui/FileActionIcons";
import {
  DetailFacts,
  DetailSection,
  DetailSections,
  DetailSummary,
  DetailTag,
  type DetailTone,
} from "@/components/ui/DetailView";
import { formatSek } from "@/domain/finance/calculations";
import { bankTransactionText } from "@/domain/finance/bank-csv";
import { appCheckFetch } from "@/lib/firebase/client";
import type { MessageKey } from "@/lib/localization/messages";
import type { BankRow } from "./data";
import { AttachmentClip, AttachmentDownloads } from "../FinanceAttachments";
import { LedgerRecordTable } from "./LedgerRecordTable";

type StatusFilter = "open" | "all" | BankRow["matchStatus"];

export const bankStatusTone: Record<BankRow["matchStatus"], DetailTone> = {
  unmatched: "negative",
  partial: "neutral",
  matched: "positive",
  skipped: "neutral",
};

export function BankStatusTag({ status }: { status: BankRow["matchStatus"] }) {
  const { t } = useLocale();
  return (
    <span className={`bank-status bank-status-${status}`}>
      {t(`bankStatus_${status}` as MessageKey)}
    </span>
  );
}

export function BankAmount({ amountMinor }: { amountMinor: number }) {
  const { t, locale } = useLocale();
  const income = amountMinor > 0;
  return (
    <span className="bank-amount">
      <span
        className={`direction-icon direction-${income ? "income" : "expense"}`}
        title={t(income ? "income" : "expense")}
      >
        {income ? <IncomePlusIcon /> : <ExpenseMinusIcon />}
      </span>
      {formatSek(Math.abs(amountMinor), locale)}
    </span>
  );
}

export function BankTransactionList({
  rows,
  canEdit,
  canDelete,
  canLink,
}: {
  rows: BankRow[];
  canEdit: boolean;
  canDelete: boolean;
  canLink: boolean;
}) {
  const { t, locale } = useLocale();
  const router = useRouter();
  const [periodMode, setPeriodMode] = useState<"month" | "all">("month");
  const [month, setMonth] = useState(
    rows[0]?.date.slice(0, 7) ?? new Date().toISOString().slice(0, 7),
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [viewing, setViewing] = useState<BankRow | null>(null);
  const [deleting, setDeleting] = useState<BankRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const inPeriod = useMemo(
    () =>
      rows.filter(
        (row) => periodMode === "all" || row.date.startsWith(`${month}-`),
      ),
    [rows, periodMode, month],
  );
  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return inPeriod.filter(
      (row) =>
        (statusFilter === "all" ||
          (statusFilter === "open"
            ? row.matchStatus === "unmatched" || row.matchStatus === "partial"
            : row.matchStatus === statusFilter)) &&
        (!query ||
          [
            row.counterparty,
            row.reference,
            row.details,
            row.message,
            row.bankNote,
            row.note,
            (Math.abs(row.amountMinor) / 100).toFixed(2),
          ].some((value) => value.toLowerCase().includes(query))),
    );
  }, [inPeriod, statusFilter, search]);
  const active = inPeriod.filter((row) => row.status === "active");
  const totals = {
    in: active
      .filter((row) => row.amountMinor > 0)
      .reduce((sum, row) => sum + row.amountMinor, 0),
    out: active
      .filter((row) => row.amountMinor < 0)
      .reduce((sum, row) => sum - row.amountMinor, 0),
    open: active.filter((row) => row.matchStatus !== "matched").length,
  };

  async function post(payload: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const response = await appCheckFetch("/api/finance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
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

  return (
    <>
      <section className="card finance-filter-bar finance-filter-bar-wide">
        <label>
          {t("period")}
          <select
            className="field"
            value={periodMode}
            onChange={(event) =>
              setPeriodMode(event.target.value as "month" | "all")
            }
          >
            <option value="month">{t("month")}</option>
            <option value="all">{t("allTime")}</option>
          </select>
        </label>
        {periodMode === "month" && (
          <div className="finance-filter-control">
            <span>{t("month")}</span>
            <MonthStepper
              value={month}
              onChange={setMonth}
              label={t("month")}
            />
          </div>
        )}
        <label>
          {t("status")}
          <select
            className="field"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as StatusFilter)
            }
          >
            <option value="all">{t("bankStatusAll")}</option>
            <option value="open">{t("bankStatusOpen")}</option>
            <option value="unmatched">{t("bankStatus_unmatched")}</option>
            <option value="partial">{t("bankStatus_partial")}</option>
            <option value="matched">{t("bankStatus_matched")}</option>
            <option value="skipped">{t("bankStatus_skipped")}</option>
          </select>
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
      </section>
      <section className="transaction-period-summary">
        <div>
          <span>{t("bankMoneyIn")}</span>
          <strong>{formatSek(totals.in, locale)}</strong>
        </div>
        <div>
          <span>{t("bankMoneyOut")}</span>
          <strong>{formatSek(totals.out, locale)}</strong>
        </div>
        <div>
          <span>{t("bankNeedsLinking")}</span>
          <strong>{totals.open}</strong>
        </div>
      </section>
      {error && !deleting && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {visible.length === 0 ? (
        <section className="card empty-state">
          {t("noBankTransactions")}
        </section>
      ) : (
        <section className="card table-wrap">
          <table className="bank-table">
            <thead>
              <tr>
                <th>{t("date")}</th>
                <th>{t("bankText")}</th>
                <th>{t("amount")}</th>
                <th>{t("bankLinkedTotal")}</th>
                <th>{t("bankDifference")}</th>
                <th>{t("status")}</th>
                <th>{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const text = bankTransactionText(row);
                return (
                  <tr key={row.id}>
                    <td>{row.date}</td>
                    <td title={text}>
                      {text || "—"}
                      {row.reference && (
                        <div className="muted bank-reference">
                          {row.reference}
                        </div>
                      )}
                      {row.attachments.length > 0 && (
                        <div className="table-attachment-clips">
                          {row.attachments.map((attachment) => (
                            <AttachmentClip
                              key={attachment.id}
                              entityType="bankTransaction"
                              entityId={row.id}
                              attachment={attachment}
                            />
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      <BankAmount amountMinor={row.amountMinor} />
                    </td>
                    <td>
                      {row.linked.length
                        ? `${formatSek(Math.abs(row.linkedMinor), locale)} (${row.linked.length})`
                        : "—"}
                    </td>
                    <td>
                      {row.status === "active" && row.linked.length
                        ? formatSek(row.differenceMinor, locale)
                        : "—"}
                    </td>
                    <td>
                      <BankStatusTag status={row.matchStatus} />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="icon-button"
                          type="button"
                          aria-label={t("viewDetails")}
                          title={t("viewDetails")}
                          onClick={() => setViewing(row)}
                        >
                          i
                        </button>
                        {canLink && row.status === "active" && (
                          <Link
                            className="table-action icon-action"
                            aria-label={t("bankLinkRecords")}
                            title={t("bankLinkRecords")}
                            href={`/finance/bank-transactions/${encodeURIComponent(row.id)}/links`}
                          >
                            <ActionIcon type="link" />
                          </Link>
                        )}
                        {canEdit && (
                          <Link
                            className="table-action icon-action"
                            aria-label={t("edit")}
                            title={t("edit")}
                            href={`/finance/bank-transactions/${encodeURIComponent(row.id)}/edit`}
                          >
                            <ActionIcon type="edit" />
                          </Link>
                        )}
                        {canEdit &&
                          row.status === "active" &&
                          row.linked.length === 0 && (
                            <button
                              className="table-action icon-action"
                              type="button"
                              aria-label={t("bankSkip")}
                              title={t("bankSkip")}
                              disabled={busy}
                              onClick={() =>
                                void post({
                                  action: "setBankTransactionIgnored",
                                  bankTransactionId: row.id,
                                  ignored: true,
                                })
                              }
                            >
                              <ActionIcon type="skip" />
                            </button>
                          )}
                        {canEdit && row.status === "ignored" && (
                          <button
                            className="table-action icon-action"
                            type="button"
                            aria-label={t("bankRestore")}
                            title={t("bankRestore")}
                            disabled={busy}
                            onClick={() =>
                              void post({
                                action: "setBankTransactionIgnored",
                                bankTransactionId: row.id,
                                ignored: false,
                              })
                            }
                          >
                            <ActionIcon type="reverse" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            className="table-action table-action-danger icon-action"
                            type="button"
                            aria-label={t("delete")}
                            title={t("delete")}
                            onClick={() => {
                              setError("");
                              setDeleting(row);
                            }}
                          >
                            <ActionIcon type="delete" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      {viewing && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={() => setViewing(null)}
        >
          <section
            className="modal detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bank-details-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="modal-header">
              <div>
                <span className="eyebrow">{t("bankTransactionDetails")}</span>
                <h2 id="bank-details-title">
                  {bankTransactionText(viewing) || viewing.date}
                </h2>
                <p className="detail-meta">
                  <span>{viewing.date}</span>
                </p>
              </div>
              <button
                className="modal-close"
                type="button"
                aria-label={t("close")}
                onClick={() => setViewing(null)}
              >
                {"×"}
              </button>
            </header>
            <DetailSummary
              tone={viewing.amountMinor > 0 ? "income" : "expense"}
              tags={
                <DetailTag tone={bankStatusTone[viewing.matchStatus]}>
                  {t(`bankStatus_${viewing.matchStatus}` as MessageKey)}
                </DetailTag>
              }
              amount={formatSek(viewing.amountMinor, locale)}
            />
            <DetailSections>
              <DetailSection title={t("detailDetails")}>
                <DetailFacts
                  rows={[
                    [t("date"), viewing.date],
                    viewing.counterparty && [
                      t("bankCounterparty"),
                      viewing.counterparty,
                    ],
                    viewing.reference && [
                      t("paymentReference"),
                      viewing.reference,
                    ],
                    viewing.details && [t("bankDetails"), viewing.details],
                    viewing.message && [t("bankMessage"), viewing.message],
                    viewing.bankNote && [t("bankOwnNotes"), viewing.bankNote],
                    viewing.balanceAfterMinor !== null && [
                      t("bankBalanceAfter"),
                      formatSek(viewing.balanceAfterMinor, locale),
                    ],
                    [
                      t("bankSource"),
                      t(
                        viewing.source === "csv"
                          ? "bankSourceCsv"
                          : "bankSourceManual",
                      ),
                    ],
                  ]}
                />
              </DetailSection>
              <DetailSection title={t("bankReconciliation")}>
                <DetailFacts
                  rows={[
                    [
                      t("bankLinkedTotal"),
                      formatSek(viewing.linkedMinor, locale),
                    ],
                    [
                      t("bankDifference"),
                      formatSek(viewing.differenceMinor, locale),
                    ],
                  ]}
                />
              </DetailSection>
            </DetailSections>
            {viewing.linked.length > 0 && (
              <DetailSection title={t("bankLinkedRecords")}>
                <LedgerRecordTable records={viewing.linked} />
              </DetailSection>
            )}
            {viewing.note && (
              <DetailSection title={t("internalNote")}>
                <p>{viewing.note}</p>
              </DetailSection>
            )}
            <AttachmentDownloads
              entityType="bankTransaction"
              entityId={viewing.id}
            />
            <footer className="modal-actions">
              <button
                className="button secondary"
                type="button"
                onClick={() => setViewing(null)}
              >
                {t("close")}
              </button>
              {canLink && viewing.status === "active" && (
                <Link
                  className="button"
                  href={`/finance/bank-transactions/${encodeURIComponent(viewing.id)}/links`}
                >
                  {t("bankLinkRecords")}
                </Link>
              )}
            </footer>
          </section>
        </div>
      )}
      {deleting && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="modal modal-small"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="bank-delete-title"
          >
            <header className="modal-header">
              <div>
                <h2 id="bank-delete-title">{t("bankDeleteTitle")}</h2>
                <p>
                  {t("bankDeleteQuestion")
                    .replace("{date}", deleting.date)
                    .replace(
                      "{amount}",
                      formatSek(deleting.amountMinor, locale),
                    )}
                </p>
              </div>
              <button
                className="modal-close"
                type="button"
                aria-label={t("close")}
                onClick={() => setDeleting(null)}
              >
                {"×"}
              </button>
            </header>
            {error && (
              <p className="notice notice-error" role="alert">
                {error}
              </p>
            )}
            <footer className="modal-actions">
              <button
                className="button secondary"
                type="button"
                onClick={() => setDeleting(null)}
              >
                {t("cancel")}
              </button>
              <button
                className="button danger"
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (
                    await post({
                      action: "deleteBankTransaction",
                      bankTransactionId: deleting.id,
                    })
                  )
                    setDeleting(null);
                }}
              >
                {busy ? t("saving") : t("delete")}
              </button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
