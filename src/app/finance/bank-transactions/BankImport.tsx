"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/components/localization/LocaleProvider";
import { FileAddIcon, FileRemoveIcon } from "@/components/ui/FileActionIcons";
import { formatSek } from "@/domain/finance/calculations";
import {
  BANK_FORMATS,
  bankTransactionText,
  type BankCsvError,
  type BankFormat,
} from "@/domain/finance/bank-csv";
import { appCheckFetch } from "@/lib/firebase/client";
import type { MessageKey } from "@/lib/localization/messages";
import type { BankImportPreviewRow } from "@/server/services/bank-transaction-service";
import { BankAmount } from "./BankTransactionList";
import { uploadFinanceAttachments } from "../FinanceAttachments";

type Preview = { rows: BankImportPreviewRow[]; errors: BankCsvError[] };

/** File types the finance attachment upload accepts. */
const ATTACHMENT_TYPES =
  "application/pdf,message/rfc822,.eml,image/jpeg,image/png,image/webp";
const MAX_ROW_FILES = 8;

/** Rows not saved yet can be imported or skipped; imported ones stay. */
const choosable = (row: BankImportPreviewRow) =>
  row.state !== "alreadyImported";

export function BankImport() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const [bank, setBank] = useState<BankFormat | "">(
    BANK_FORMATS.length === 1 ? BANK_FORMATS[0] : "",
  );
  const [file, setFile] = useState<File | null>(null);
  /** Remounts the file field so Cancel clears it. */
  const [fileFieldKey, setFileFieldKey] = useState(0);
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  /** Files to attach to each imported row, by import key. */
  const [rowFiles, setRowFiles] = useState<Record<string, File[]>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{
    imported: number;
    skipped: number;
    attachmentsFailed: number;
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

  /** Back to choosing a file; nothing is saved. */
  function reset() {
    setPreview(null);
    setChosen(new Set());
    setRowFiles({});
    setFile(null);
    setCsv("");
    setFileName("");
    setError("");
    setFileFieldKey((key) => key + 1);
  }

  async function read() {
    if (!file || !bank) return;
    setPreview(null);
    setRowFiles({});
    setDone(null);
    setError("");
    setBusy(true);
    try {
      // Swedish banks often export in Windows-1252 rather than UTF-8.
      const bytes = await file.arrayBuffer();
      let text = new TextDecoder("utf-8").decode(bytes);
      if (text.includes("�"))
        text = new TextDecoder("windows-1252").decode(bytes);
      setCsv(text);
      setFileName(file.name);
      const result = (await send({
        csv: text,
        bank,
        commit: false,
      })) as Preview;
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
      const result = (await send({ csv, bank, commit: true, decisions })) as {
        imported: number;
        skipped: number;
        ids: Record<string, string>;
      };
      // Files go to the rows once the rows exist.
      let attachmentsFailed = 0;
      for (const [key, files] of Object.entries(rowFiles)) {
        const id = result.ids[key];
        if (!id || !files.length || !chosen.has(key)) continue;
        const upload = await uploadFinanceAttachments(
          "bankTransaction",
          id,
          files,
        );
        if (!upload.ok) attachmentsFailed += 1;
      }
      setDone({
        imported: result.imported,
        skipped: result.skipped,
        attachmentsFailed,
      });
      reset();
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

  function addRowFiles(key: string, selected: File[]) {
    setRowFiles((current) => ({
      ...current,
      [key]: [...(current[key] ?? []), ...selected].slice(0, MAX_ROW_FILES),
    }));
  }

  function removeRowFile(key: string, index: number) {
    setRowFiles((current) => ({
      ...current,
      [key]: (current[key] ?? []).filter((_, item) => item !== index),
    }));
  }

  return (
    <>
      <section className="card form-grid">
        <label>
          {t("bankImportBank")}
          <select
            className="field"
            value={bank}
            disabled={busy || Boolean(preview)}
            onChange={(event) => setBank(event.target.value as BankFormat)}
            required
          >
            {BANK_FORMATS.length > 1 && <option value="">{t("select")}</option>}
            {BANK_FORMATS.map((format) => (
              <option key={format} value={format}>
                {t(`bankFormat_${format}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>
        <label className="form-wide">
          {t("bankImportFile")}
          <input
            key={fileFieldKey}
            className="field"
            type="file"
            accept=".csv,text/csv"
            disabled={busy || Boolean(preview)}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setDone(null);
              setError("");
            }}
          />
        </label>
        <p className="form-wide muted">{t("bankImportHelp")}</p>
        {!preview && (
          <div className="form-wide actions">
            <button
              className="button"
              type="button"
              disabled={busy || !file || !bank}
              onClick={() => void read()}
            >
              {busy ? t("loading") : t("bankImportRead")}
            </button>
          </div>
        )}
        {error && (
          <p className="form-wide notice notice-error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p
            className={`form-wide notice ${done.attachmentsFailed ? "notice-warning" : "notice-success"}`}
          >
            {t("bankImportDone")
              .replace("{imported}", String(done.imported))
              .replace("{skipped}", String(done.skipped))}{" "}
            {done.attachmentsFailed > 0 &&
              `${t("bankImportAttachmentsFailed").replace(
                "{count}",
                String(done.attachmentsFailed),
              )} `}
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
                  <th>{t("amount")}</th>
                  <th>{t("bankBalanceAfter")}</th>
                  <th>{t("status")}</th>
                  <th>{t("attachments")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const importing = choosable(row) && chosen.has(row.importKey);
                  return (
                    <tr
                      key={row.importKey}
                      className={importing ? undefined : "bank-import-skipped"}
                    >
                      <td>
                        <input
                          type="checkbox"
                          aria-label={t("bankImportThisRow")}
                          checked={importing}
                          disabled={!choosable(row)}
                          onChange={() => toggle(row.importKey)}
                        />
                      </td>
                      <td>{row.date}</td>
                      <td>
                        {bankTransactionText(row) || "—"}
                        {row.reference && (
                          <div className="muted bank-reference">
                            {row.reference}
                          </div>
                        )}
                      </td>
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
                            : importing
                              ? t("bankImportStateNew")
                              : t("bankImportStateSkip")}
                      </td>
                      <td>
                        <RowAttachments
                          files={rowFiles[row.importKey] ?? []}
                          // Only rows that will be imported get files.
                          enabled={importing}
                          onAdd={(selected) =>
                            addRowFiles(row.importKey, selected)
                          }
                          onRemove={(index) =>
                            removeRowFile(row.importKey, index)
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
          <div className="actions bank-import-actions">
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={reset}
            >
              {t("bankImportCancel")}
            </button>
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

/** Files picked for one row of the import, added once the row is saved. */
function RowAttachments({
  files,
  enabled,
  onAdd,
  onRemove,
}: {
  files: File[];
  enabled: boolean;
  onAdd(files: File[]): void;
  onRemove(index: number): void;
}) {
  const { t } = useLocale();
  if (!enabled) return <>—</>;
  return (
    <div className="bank-row-files">
      {files.map((file, index) => (
        <span key={`${file.name}-${index}`} className="bank-row-file">
          <span title={file.name}>{file.name}</span>
          <button
            className="attachment-remove"
            type="button"
            aria-label={t("removeAttachment").replace("{name}", file.name)}
            title={t("removeAttachment").replace("{name}", file.name)}
            onClick={() => onRemove(index)}
          >
            <FileRemoveIcon />
          </button>
        </span>
      ))}
      {files.length < MAX_ROW_FILES && (
        <label
          className="table-action icon-action bank-row-add"
          aria-label={t("bankImportAddFiles")}
          title={t("bankImportAddFiles")}
        >
          <FileAddIcon />
          <input
            type="file"
            hidden
            multiple
            accept={ATTACHMENT_TYPES}
            onChange={(event) => {
              onAdd(Array.from(event.target.files ?? []));
              event.currentTarget.value = "";
            }}
          />
        </label>
      )}
    </div>
  );
}
