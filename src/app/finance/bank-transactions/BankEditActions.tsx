"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/components/localization/LocaleProvider";
import { InfoTip } from "@/components/ui/InfoTip";
import { appCheckFetch } from "@/lib/firebase/client";
import type { MessageKey } from "@/lib/localization/messages";

/**
 * Linking and skipping, kept on the edit page so the list only needs view,
 * edit and delete.
 */
export function BankEditActions({
  bankTransactionId,
  status,
  linkedCount,
  canLink,
}: {
  bankTransactionId: string;
  status: "active" | "ignored";
  linkedCount: number;
  canLink: boolean;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function setIgnored(ignored: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await appCheckFetch("/api/finance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "setBankTransactionIgnored",
          bankTransactionId,
          ignored,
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
      router.refresh();
    } catch {
      setError(t("serverUnavailable"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card bank-edit-actions">
      {status === "ignored" ? (
        <p className="notice">{t("bankSkippedNotice")}</p>
      ) : null}
      <div className="actions">
        {canLink && status === "active" && (
          <Link
            className="button"
            href={`/finance/bank-transactions/${encodeURIComponent(bankTransactionId)}/links`}
          >
            {t("bankLinkRecords")}
          </Link>
        )}
        {status === "active" && linkedCount === 0 && (
          <span className="bank-edit-skip">
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={() => void setIgnored(true)}
            >
              {t("bankSkip")}
            </button>
            <InfoTip text={t("bankSkipTip")} />
          </span>
        )}
        {status === "ignored" && (
          <button
            className="button secondary"
            type="button"
            disabled={busy}
            onClick={() => void setIgnored(false)}
          >
            {t("bankRestore")}
          </button>
        )}
      </div>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
