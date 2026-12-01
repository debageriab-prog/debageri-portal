"use client";

import type { ReactNode } from "react";
import { useLocale } from "@/components/localization/LocaleProvider";
import {
  ExpenseMinusIcon,
  IncomePlusIcon,
} from "@/components/ui/FileActionIcons";
import { formatSek } from "@/domain/finance/calculations";
import { countsTowardBank, signedRecordMinor } from "@/domain/finance/bank-csv";
import type { LedgerOption } from "./data";

/** Income and expense records, optionally with a checkbox or an action. */
export function LedgerRecordTable({
  records,
  selected,
  onToggle,
  onToggleAll,
  action,
}: {
  records: LedgerOption[];
  selected?: ReadonlySet<string>;
  onToggle?: (id: string) => void;
  onToggleAll?: (checked: boolean) => void;
  action?: (record: LedgerOption) => ReactNode;
}) {
  const { t, locale } = useLocale();
  const language = locale === "sv-SE" ? "sv" : "en";
  const selecting = Boolean(selected && onToggle);
  return (
    <div className="table-wrap">
      <table className="bank-ledger-table">
        <thead>
          <tr>
            {selecting && (
              <th>
                {onToggleAll && (
                  <input
                    type="checkbox"
                    aria-label={t("selectAll")}
                    checked={
                      records.length > 0 &&
                      records.every((record) => selected!.has(record.id))
                    }
                    onChange={(event) => onToggleAll(event.target.checked)}
                  />
                )}
              </th>
            )}
            <th>{t("date")}</th>
            <th>{t("type")}</th>
            <th>{t("category")}</th>
            <th>{t("bankRecordPerson")}</th>
            <th>{t("description")}</th>
            <th>{t("bankRecordAmount")}</th>
            {action && <th>{t("actions")}</th>}
          </tr>
        </thead>
        <tbody>
          {records.map((record) => {
            const counts = countsTowardBank(record);
            return (
              <tr
                key={record.id}
                className={counts ? undefined : "bank-ledger-reversed"}
              >
                {selecting && (
                  <td>
                    <input
                      type="checkbox"
                      aria-label={t("bankSelectRecord")}
                      checked={selected!.has(record.id)}
                      onChange={() => onToggle!(record.id)}
                    />
                  </td>
                )}
                <td>{record.date}</td>
                <td>
                  <span
                    className={`direction-icon direction-${record.direction}`}
                    title={t(record.direction)}
                  >
                    {record.direction === "income" ? (
                      <IncomePlusIcon />
                    ) : (
                      <ExpenseMinusIcon />
                    )}
                  </span>
                </td>
                <td>
                  {record.reached
                    ? (record.categoryName?.[language] ?? "—")
                    : t("bankRecordOutOfReach")}
                </td>
                <td>
                  {record.ownerName || (record.reached ? t("company") : "—")}
                </td>
                <td title={record.description}>
                  {record.description || "—"}
                  {!counts && (
                    <div className="muted">{t("bankRecordReversed")}</div>
                  )}
                </td>
                <td>{formatSek(signedRecordMinor(record), locale)}</td>
                {action && <td>{action(record)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
