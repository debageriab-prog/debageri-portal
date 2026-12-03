"use client";

import { useMemo, useState } from "react";
import { useLocale } from "@/components/localization/LocaleProvider";
import { formatSek } from "@/domain/finance/calculations";
import {
  categoriesInMonths,
  compareMonths,
  type ComparableTransaction,
} from "@/domain/finance/month-comparison";
import { isMonth, shiftMonth } from "@/lib/dates/month";
import { CategoryMultiselect } from "./CategoryMultiselect";
import {
  ExpenseMinusIcon,
  IncomePlusIcon,
} from "@/components/ui/FileActionIcons";

interface Category {
  id: string;
  code: string;
  name: { en: string; sv: string };
  direction: "income" | "expense";
}

function MonthPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (month: string) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="finance-filter-control">
      <span>{label}</span>
      <div className="month-stepper">
        <button
          className="button secondary month-step-button"
          type="button"
          aria-label={t("previousMonth")}
          title={t("previousMonth")}
          onClick={() => onChange(shiftMonth(value, -1))}
        >
          {"‹"}
        </button>
        <input
          className="field"
          type="month"
          aria-label={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          className="button secondary month-step-button"
          type="button"
          aria-label={t("nextMonth")}
          title={t("nextMonth")}
          onClick={() => onChange(shiftMonth(value, 1))}
        >
          {"›"}
        </button>
      </div>
    </div>
  );
}

export function MonthComparisonDialog({
  month,
  transactions,
  categories,
  people,
  onClose,
}: {
  /** The month being viewed (`YYYY-MM`), the comparison's source; the target starts as the month before. */
  month: string;
  transactions: ComparableTransaction[];
  categories: Category[];
  people: Array<{ id: string; displayName: string }>;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const [sourceMonth, setSourceMonth] = useState(month);
  const [targetMonth, setTargetMonth] = useState(shiftMonth(month, -1));
  // Categories the user unticked; everything else is included.
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const validMonths = isMonth(sourceMonth) && isMonth(targetMonth);
  const categoryName = (id: string) => {
    const item = categories.find((category) => category.id === id);
    return item ? item.name[locale === "sv-SE" ? "sv" : "en"] : "—";
  };
  const personName = (personId: string | null) =>
    personId
      ? (people.find((person) => person.id === personId)?.displayName ?? "—")
      : t("companyOnly");
  const monthLabel = (value: string) =>
    isMonth(value)
      ? new Intl.DateTimeFormat(locale, {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }).format(new Date(`${value}-01T12:00:00Z`))
      : value;
  const sourceLabel = monthLabel(sourceMonth);
  const targetLabel = monthLabel(targetMonth);

  const availableCategories = useMemo(() => {
    const used = new Set(
      validMonths
        ? categoriesInMonths(transactions, [sourceMonth, targetMonth])
        : [],
    );
    return categories
      .filter((category) => used.has(category.id))
      .sort(
        (a, b) =>
          (a.direction === b.direction
            ? 0
            : a.direction === "income"
              ? -1
              : 1) || a.code.localeCompare(b.code),
      );
  }, [categories, sourceMonth, targetMonth, transactions, validMonths]);

  const comparison = useMemo(
    () =>
      validMonths
        ? compareMonths(
            transactions,
            sourceMonth,
            targetMonth,
            new Set(
              availableCategories
                .map((category) => category.id)
                .filter((id) => !excluded.has(id)),
            ),
          )
        : null,
    [
      availableCategories,
      excluded,
      sourceMonth,
      targetMonth,
      transactions,
      validMonths,
    ],
  );

  // In the category filter's order, then by person with company last.
  const expenseDifferences = (comparison?.expenseDifferences ?? [])
    .slice()
    .sort(
      (a, b) =>
        availableCategories.findIndex((item) => item.id === a.categoryId) -
          availableCategories.findIndex((item) => item.id === b.categoryId) ||
        (a.personId === null ? 1 : 0) - (b.personId === null ? 1 : 0) ||
        personName(a.personId).localeCompare(personName(b.personId), locale),
    );

  const difference = (source: number, target: number) => {
    const change = target - source;
    return (
      <td className={`numeric${change < 0 ? " finance-compare-down" : ""}`}>
        {change > 0 ? "+" : ""}
        {formatSek(change, locale)}
      </td>
    );
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="modal finance-compare-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="finance-compare-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-header">
          <div>
            <h2 id="finance-compare-title">{t("compareIncomeExpense")}</h2>
            <p>{t("compareIncomeExpenseIntro")}</p>
          </div>
          <button
            className="modal-close"
            type="button"
            aria-label={t("close")}
            onClick={onClose}
          >
            {"×"}
          </button>
        </header>

        <div className="finance-compare-months">
          <MonthPicker
            label={t("compareSourceMonth")}
            value={sourceMonth}
            onChange={setSourceMonth}
          />
          <button
            className="button secondary finance-compare-swap"
            type="button"
            aria-label={t("compareSwapMonths")}
            title={t("compareSwapMonths")}
            onClick={() => {
              setSourceMonth(targetMonth);
              setTargetMonth(sourceMonth);
            }}
          >
            {"⇄"}
          </button>
          <MonthPicker
            label={t("compareTargetMonth")}
            value={targetMonth}
            onChange={setTargetMonth}
          />
          <CategoryMultiselect
            label={t("compareCategories")}
            categories={availableCategories}
            selectedIds={availableCategories
              .map((category) => category.id)
              .filter((id) => !excluded.has(id))}
            onChange={(selectedIds) =>
              setExcluded(
                new Set(
                  availableCategories
                    .map((category) => category.id)
                    .filter((id) => !selectedIds.includes(id)),
                ),
              )
            }
          />
        </div>

        {!comparison ? (
          <p className="notice notice-warning">{t("compareChooseMonths")}</p>
        ) : (
          <>
            <h3>{t("compareTotals")}</h3>
            <div className="table-wrap">
              <table className="bank-table finance-compare-table">
                <thead>
                  <tr>
                    <th />
                    <th className="numeric">{sourceLabel}</th>
                    <th className="numeric">{targetLabel}</th>
                    <th className="numeric">{t("compareDifference")}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>{t("totalIncome")}</strong>
                    </td>
                    <td className="numeric">
                      {formatSek(comparison.source.incomeMinor, locale)}
                    </td>
                    <td className="numeric">
                      {formatSek(comparison.target.incomeMinor, locale)}
                    </td>
                    {difference(
                      comparison.source.incomeMinor,
                      comparison.target.incomeMinor,
                    )}
                  </tr>
                  <tr>
                    <td>
                      <strong>{t("totalExpenses")}</strong>
                    </td>
                    <td className="numeric">
                      {formatSek(comparison.source.expenseMinor, locale)}
                    </td>
                    <td className="numeric">
                      {formatSek(comparison.target.expenseMinor, locale)}
                    </td>
                    {difference(
                      comparison.source.expenseMinor,
                      comparison.target.expenseMinor,
                    )}
                  </tr>
                </tbody>
                <tbody className="finance-compare-result">
                  <tr>
                    <td>
                      <strong>{t("compareResult")}</strong>
                    </td>
                    <td className="numeric">
                      <strong>
                        {formatSek(comparison.source.resultMinor, locale)}
                      </strong>
                    </td>
                    <td className="numeric">
                      <strong>
                        {formatSek(comparison.target.resultMinor, locale)}
                      </strong>
                    </td>
                    {difference(
                      comparison.source.resultMinor,
                      comparison.target.resultMinor,
                    )}
                  </tr>
                </tbody>
              </table>
            </div>

            <h3>{t("compareByCategory")}</h3>
            {comparison.categories.length === 0 ? (
              <p className="muted">{t("compareNoRecords")}</p>
            ) : (
              <div className="table-wrap">
                <table className="bank-table finance-compare-table">
                  <thead>
                    <tr>
                      <th>{t("category")}</th>
                      <th>{t("type")}</th>
                      <th className="numeric">{sourceLabel}</th>
                      <th className="numeric">{targetLabel}</th>
                      <th className="numeric">{t("compareDifference")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.categories.map((row) => (
                      <tr key={row.categoryId}>
                        <td>{categoryName(row.categoryId)}</td>
                        <td>
                          <span className="finance-compare-type">
                            <span
                              className={`direction-icon direction-${row.direction}`}
                            >
                              {row.direction === "income" ? (
                                <IncomePlusIcon />
                              ) : (
                                <ExpenseMinusIcon />
                              )}
                            </span>
                            {t(row.direction)}
                          </span>
                        </td>
                        <td className="numeric">
                          {formatSek(row.sourceMinor, locale)}
                        </td>
                        <td className="numeric">
                          {formatSek(row.targetMinor, locale)}
                        </td>
                        {difference(row.sourceMinor, row.targetMinor)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <h3>{t("compareExpenseDifferences")}</h3>
            {expenseDifferences.length === 0 ? (
              <p className="notice notice-success">
                {t("compareNothingMissing")}
              </p>
            ) : (
              <div className="table-wrap">
                <table className="bank-table finance-compare-table">
                  <thead>
                    <tr>
                      <th>{t("category")}</th>
                      <th>{t("consultant")}</th>
                      <th className="numeric">
                        {t("compareTotalIn").replace("{month}", sourceLabel)}
                      </th>
                      <th className="numeric">
                        {t("compareTotalIn").replace("{month}", targetLabel)}
                      </th>
                      <th className="numeric">{t("compareDifference")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expenseDifferences.map((row) => (
                      <tr key={`${row.categoryId}|${row.personId ?? ""}`}>
                        <td>{categoryName(row.categoryId)}</td>
                        <td>{personName(row.personId)}</td>
                        <td className="numeric">
                          {formatSek(row.sourceMinor, locale)}
                          <div className="muted finance-compare-count">
                            {t("compareRecordCount").replace(
                              "{count}",
                              String(row.sourceCount),
                            )}
                          </div>
                        </td>
                        <td className="numeric">
                          {formatSek(row.targetMinor, locale)}
                          <div className="muted finance-compare-count">
                            {t("compareRecordCount").replace(
                              "{count}",
                              String(row.targetCount),
                            )}
                          </div>
                        </td>
                        {difference(row.sourceMinor, row.targetMinor)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="muted finance-compare-note">
              {t("compareAmountsNote")}
            </p>
          </>
        )}

        <footer className="modal-actions">
          <button className="button secondary" type="button" onClick={onClose}>
            {t("close")}
          </button>
        </footer>
      </section>
    </div>
  );
}
