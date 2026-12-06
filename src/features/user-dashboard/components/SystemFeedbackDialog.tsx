"use client";

import { useRef, useState } from "react";
import { Send, X } from "lucide-react";
import { useDialogA11y } from "@components/shared/useDialogA11y";
import { useLanguage } from "@/i18n/LanguageProvider";
import { systemFeedbackApi } from "@/lib/apiClient";

export type FeedbackContext = {
  contextType: "matching" | "interview" | "practice_progress" | "general";
  contextId?: string;
  title?: string;
};

type Props = { open: boolean; onClose: () => void; contexts?: FeedbackContext[] };
type Entry = { rating: "helpful" | "not_helpful" | null; category: string; comment: string; sent: boolean };

export function SystemFeedbackDialog({ open, onClose, contexts = [{ contextType: "general" }] }: Props) {
  const { t } = useLanguage();
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [error, setError] = useState("");
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const requestKeys = useRef(new Map<string, string>());
  const dialogRef = useDialogA11y<HTMLDivElement>(open, sendingKey ? undefined : onClose);

  if (!open) return null;

  const entryFor = (key: string): Entry => entries[key] ?? { rating: null, category: "", comment: "", sent: false };
  const updateEntry = (key: string, patch: Partial<Entry>) => {
    setEntries((current) => ({ ...current, [key]: { ...entryFor(key), ...patch } }));
  };
  const submit = async (context: FeedbackContext, key: string, entry: Entry) => {
    if (!entry.rating && !entry.category && !entry.comment.trim()) return;
    setSendingKey(key);
    setError("");
    const idempotencyKey = requestKeys.current.get(key) ?? globalThis.crypto.randomUUID();
    requestKeys.current.set(key, idempotencyKey);
    try {
      await systemFeedbackApi.submit({
        contextType: context.contextType,
        contextId: context.contextId,
        idempotencyKey,
        rating: entry.rating ?? undefined,
        category: entry.category || undefined,
        comment: entry.comment.trim() || undefined,
      });
      updateEntry(key, { sent: true });
      requestKeys.current.delete(key);
    } catch {
      setError(t("systemFeedback.error"));
    } finally {
      setSendingKey(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <button className="absolute inset-0 bg-[#14244B]/40 backdrop-blur-[2px]" onClick={sendingKey ? undefined : onClose} aria-label={t("systemFeedback.close")} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="system-feedback-title"
        tabIndex={-1}
        className="anim-pop relative z-10 w-full max-w-md rounded-3xl bg-white p-5 shadow-[0_30px_80px_-30px_rgba(20,36,75,0.45)] outline-none sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="system-feedback-title" className="text-lg font-bold text-[#14244B]">{t("systemFeedback.title")}</h2>
            <p className="mt-1 text-sm text-[#607096]">{t("systemFeedback.description")}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("systemFeedback.close")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#607096] hover:bg-[#F0F4FC]">
            <X className="size-4" />
          </button>
        </div>
        <div className="max-h-[65vh] space-y-5 overflow-y-auto pr-1">
          {contexts.map((context, index) => {
            const key = `${context.contextType}:${context.contextId ?? index}`;
            const entry = entryFor(key);
            return (
              <section key={key} className="rounded-2xl border border-[#EAEFF8] p-4">
                {context.title && <h3 className="mb-3 text-sm font-bold text-[#14244B]">{context.title}</h3>}
                {entry.sent ? <p role="status" className="text-sm font-medium text-[#247A4D]">{t("systemFeedback.sent")}</p> : <>
            <fieldset className="mb-4">
              <legend className="mb-2 text-sm font-semibold text-[#14244B]">{t("systemFeedback.ratingLabel")}</legend>
              <div className="grid grid-cols-2 gap-2">
                {(["helpful", "not_helpful"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={entry.rating === value}
                    onClick={() => updateEntry(key, { rating: value })}
                    className={`min-h-11 rounded-xl border px-3 text-sm font-medium transition-colors ${entry.rating === value ? "border-[#204195] bg-[#EEF2FD] text-[#204195]" : "border-[#DCE4F3] text-[#607096] hover:bg-[#F8FAFC]"}`}
                  >
                    {t(value === "helpful" ? "systemFeedback.helpful" : "systemFeedback.notHelpful")}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="mb-3 block text-sm font-semibold text-[#14244B]">
              {t("systemFeedback.categoryLabel")}
              <select value={entry.category} onChange={(event) => updateEntry(key, { category: event.target.value })} className="mt-1.5 min-h-11 w-full rounded-xl border border-[#DCE4F3] bg-white px-3 font-normal text-[#14244B]">
                <option value="">{t("systemFeedback.categoryPlaceholder")}</option>
                <option value="incorrect_result">{t("systemFeedback.categoryIncorrect")}</option>
                <option value="missing_information">{t("systemFeedback.categoryMissing")}</option>
                <option value="technical_issue">{t("systemFeedback.categoryTechnical")}</option>
                <option value="usability">{t("systemFeedback.categoryUsability")}</option>
                <option value="other">{t("systemFeedback.categoryOther")}</option>
              </select>
            </label>
            <label className="block text-sm font-semibold text-[#14244B]">
              {t("systemFeedback.commentLabel")}
              <textarea value={entry.comment} onChange={(event) => updateEntry(key, { comment: event.target.value })} maxLength={4000} rows={3} placeholder={t("systemFeedback.commentPlaceholder")} className="mt-1.5 w-full resize-y rounded-xl border border-[#DCE4F3] px-3 py-2.5 font-normal text-[#14244B] outline-none focus:border-[#204195]" />
            </label>
            {error && <p role="alert" className="mt-3 text-sm text-[#B42318]">{error}</p>}
            <button type="button" disabled={sendingKey === key || (!entry.rating && !entry.category && !entry.comment.trim())} onClick={() => void submit(context, key, entry)} data-autofocus={index === 0 ? true : undefined} className="mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-[#204195] px-4 text-sm font-semibold text-white hover:bg-[#183275] disabled:cursor-not-allowed disabled:opacity-50"><Send className="size-4" />{sendingKey === key ? t("systemFeedback.sending") : t("systemFeedback.submit")}</button>
                </>}
              </section>
            );
          })}
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-11 rounded-full px-5 text-sm font-semibold text-[#607096] hover:bg-[#F8FAFC]">{t("systemFeedback.skip")}</button>
        </div>
      </div>
    </div>
  );
}
