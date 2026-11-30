"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/components/localization/LocaleProvider";
import { formatSek } from "@/domain/finance/calculations";
import {
  bankTransactionText,
  type BankCsvError,
} from "@/domain/finance/bank-csv";
import { appCheckFetch } from "@/lib/firebase/client";
import type { MessageKey } from "@/lib/localization/messages";
import type { BankImportPreviewRow } from "@/server/services/bank-transaction-service";
import { BankAmount } from "./BankTransactionList";

type Preview = { rows: BankImportPreviewRow[]; errors: BankCsvError[] };

/** Rows not saved yet can be imported or skipped; imported ones stay. */
const choosable = (row: BankImportPreviewRow) =>
  row.state !== "alreadyImported";

export function BankImport() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{
    imported: number;
    skipped: number;
  } | null>(null);

  async function send(body: Record<string, unknown>) {
    const response = await appCheckFetch("/api/finance/bank-import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    > & { error?: string };
    if (!response.ok)
      throw new Error(
        t(
          `financeError_${result.error ?? "financeOperationFailed"}` as MessageKey,
        ),
      );
    return result;
  }

  async function choose(file: File | undefined) {
    setPreview(null);
    setDone(null);
    setError("");
    if (!file) return;
    setBusy(true);
    try {
      // Swedish banks often export in Windows-1252 rather than UTF-8.
      const bytes = await file.arrayBuffer();
      let text = new TextDecoder("utf-8").decode(bytes);
      if (text.includes("�"))
        text = new TextDecoder("windows-1252").decode(bytes);
      setCsv(text);
      setFileName(file.name);
      const result = (await send({ csv: text, commit: false })) as Preview;
      setPreview(result);
      setChosen(
        new Set(
          result.rows
            .filter((row) => row.state === "new")
            .map((row) => row.importKey),
        ),
      );
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : t("serverUnavailable"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!preview) return;
    setBusy(true);
    setError("");
    try {
      const decisions = Object.fromEntries(
        preview.rows
          .filter(choosable)
          .map((row) => [
            row.importKey,
            chosen.has(row.importKey) ? "import" : "skip",
          ]),
      );
      const result = (await send({ csv, commit: true, decisions })) as {
        imported: number;
        skipped: number;
      };
      setDone({ imported: result.imported, skipped: result.skipped });
      setPreview(null);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : t("serverUnavailable"),
      );
    } finally {
      setBusy(false);
    }
  }

  const rows = preview?.rows ?? [];
  const open = rows.filter(choosable);
  const toImport = open.filter((row) => chosen.has(row.importKey)).length;
  const newlySkipped = open.filter(
    (row) => row.state === "new" && !chosen.has(row.importKey),
  ).length;

  function toggle(key: string) {
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <>
      <section className="card form-grid">
        <label className="form-wide">
          {t("bankImportFile")}
          <input
            className="field"
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(event) => void choose(event.target.files?.[0])}
          />
        </label>
        <p className="form-wide muted">{t("bankImportHelp")}</p>
        {error && (
          <p className="form-wide notice notice-error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p className="form-wide notice notice-success">
            {t("bankImportDone")
              .replace("{imported}", String(done.imported))
              .replace("{skipped}", String(done.skipped))}{" "}
            <Link className="text-link" href="/finance/bank-transactions">
              {t("backToBankTransactions")}
            </Link>
          </p>
        )}
      </section>
      {preview && (
        <>
          <p className="notice">
            {t("bankImportSummary")
              .replace("{file}", fileName)
              .replace("{rows}", String(rows.length))
              .replace("{import}", String(toImport))
              .replace("{skip}", String(newlySkipped))
              .replace("{existing}", String(rows.length - open.length))}
          </p>
          {preview.errors.length > 0 && (
            <div className="notice notice-warning">
              <strong>{t("bankImportRowsWithErrors")}</strong>
              <ul>
                {preview.errors.map((rowError) => (
                  <li key={rowError.row}>
                    {t("bankImportRow").replace("{row}", String(rowError.row))}:{" "}
                    {t(rowError.message)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <section className="card table-wrap">
            <table className="bank-table bank-import-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label={t("selectAll")}
                      checked={
                        open.length > 0 &&
                        open.every((row) => chosen.has(row.importKey))
                      }
                      onChange={(event) =>
                        setChosen(
                          event.target.checked
                            ? new Set(open.map((row) => row.importKey))
                            : new Set(),
                        )
                      }
                    />
                  </th>
                  <th>{t("date")}</th>
                  <th>{t("bankText")}</th>
                  <th>{t("paymentReference")}</th>
                  <th>{t("amount")}</th>
                  <th>{t("bankBalanceAfter")}</th>
                  <th>{t("status")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.importKey}
                    className={
                      choosable(row) && chosen.has(row.importKey)
                        ? undefined
                        : "bank-import-skipped"
                    }
                  >
                    <td>
                      <input
                        type="checkbox"
                        aria-label={t("bankImportThisRow")}
                        checked={choosable(row) && chosen.has(row.importKey)}
                        disabled={!choosable(row)}
                        onChange={() => toggle(row.importKey)}
                      />
                    </td>
                    <td>{row.date}</td>
                    <td>{bankTransactionText(row) || "—"}</td>
                    <td>{row.reference || "—"}</td>
                    <td>
                      <BankAmount amountMinor={row.amountMinor} />
                    </td>
                    <td>
                      {row.balanceAfterMinor === null
                        ? "—"
                        : formatSek(row.balanceAfterMinor, locale)}
                    </td>
                    <td>
                      {row.state === "alreadyImported"
                        ? t("bankImportStateImported")
                        : row.state === "previouslySkipped"
                          ? t("bankImportStateSkipped")
                          : chosen.has(row.importKey)
                            ? t("bankImportStateNew")
                            : t("bankImportStateSkip")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <div className="actions">
            <button
              className="button"
              type="button"
              // Nothing to save when no row is imported or newly skipped.
              disabled={busy || toImport + newlySkipped === 0}
              onClick={() => void confirm()}
            >
              {busy
                ? t("saving")
                : t("bankImportConfirm")
                    .replace("{import}", String(toImport))
                    .replace("{skip}", String(newlySkipped))}
            </button>
          </div>
        </>
      )}
    </>
  );
}
