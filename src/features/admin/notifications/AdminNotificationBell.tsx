"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertOctagon, AlertTriangle, Bell, BellRing, CheckCheck, Info, X } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageProvider";
import { useNow } from "@features/admin/pipeline/hooks/useNow";
import { fill } from "@features/admin/pipeline/utils/pipelineFormat";
import {
  linkOf,
  markAllRead,
  markRead,
  requestPermission,
  severityOf,
  useAdminNotifications,
  useNotifications,
} from "./useAdminNotifications";

const SEVERITY = {
  error: { Icon: AlertOctagon, color: "text-[#C43B3B]", tint: "bg-[#FDF2F2]" },
  warning: { Icon: AlertTriangle, color: "text-[#8A5A00]", tint: "bg-[#FFF8E6]" },
  info: { Icon: Info, color: "text-[#204195]", tint: "bg-[#EEF2FD]" },
} as const;

/** "vừa xong", "5 phút trước", "2 giờ trước", "19/10". */
export function timeAgo(iso: string, now: number, t: (key: string) => string): string {
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return "";
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return t("adminNotify.justNow");
  if (minutes < 60) return fill(t("adminNotify.minutesAgo"), { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return fill(t("adminNotify.hoursAgo"), { n: hours });
  const date = new Date(at);
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Bell with the unread count; opens the notifications in a centred modal.
 * Clicking one marks it read and opens the interview (or page) it is about.
 */
export default function AdminNotificationBell({ align = "right" }: { align?: "right" | "left" }) {
  const { t } = useLanguage();
  const state = useAdminNotifications();
  const { permission } = state;
  return (
    <NotificationBell
      align={align}
      state={state}
      footer={(close) => (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[#EAEFF8] bg-[#FBFCFE] px-5 py-3 text-xs text-[#607096]">
          {permission === "default" ? (
            <button
              type="button"
              onClick={() => void requestPermission()}
              className="font-semibold text-[#204195] hover:underline"
            >
              {t("adminNotify.enableDesktop")}
            </button>
          ) : permission === "granted" ? (
            t("adminNotify.desktopOn")
          ) : permission === "denied" ? (
            t("adminNotify.desktopBlocked")
          ) : (
            t("adminNotify.desktopUnsupported")
          )}
          <Link href="/admin/ai" onClick={close} className="font-semibold text-[#204195] hover:underline">
            {t("adminNotify.openHealth")}
          </Link>
        </div>
      )}
    />
  );
}

/** The candidate's bell: same list, polled only (no admin socket, no admin links). */
export function CandidateNotificationBell({ align = "right" }: { align?: "right" | "left" }) {
  return <NotificationBell align={align} state={useNotifications()} />;
}

function NotificationBell({
  state,
  footer,
}: {
  /** Kept for callers; the panel is a centred modal and no longer anchored to the bell. */
  align: "right" | "left";
  state: ReturnType<typeof useNotifications>;
  footer?: (close: () => void) => ReactNode;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const { items, unread, loaded } = state;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const titleId = useId();
  const now = useNow(60_000, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    // The page behind the modal must not scroll.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  const label = unread ? fill(t("adminNotify.bellUnread"), { n: unread }) : t("adminNotify.bell");
  const RingIcon = unread ? BellRing : Bell;
  const close = () => setOpen(false);

  const modal = open ? (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#14244B]/60 p-4 backdrop-blur-[2px]"
      onPointerDown={(event) => {
        // Only a click on the backdrop itself closes; clicks inside the panel do not bubble here as "outside".
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        id={panelId}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#DCE4F3] bg-white shadow-[0_32px_80px_-24px_rgba(20,36,75,0.5)]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#EAEFF8] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-[#EEF2FD] text-[#204195]">
              <RingIcon className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id={titleId} className="font-display text-lg font-bold text-[#14244B]">
                {t("adminNotify.title")}
              </h2>
              {unread ? <p className="text-xs text-[#607096]">{label}</p> : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unread ? (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[#204195] ring-1 ring-[#C9D7F1] transition-colors hover:bg-[#EEF2FD]"
              >
                <CheckCheck className="size-4" aria-hidden="true" />
                {t("adminNotify.markAll")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={close}
              aria-label={t("adminNotify.close")}
              title={t("adminNotify.close")}
              className="grid size-9 place-items-center rounded-xl text-[#607096] transition-colors hover:bg-[#F5F8FF] hover:text-[#14244B]"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <ul className="min-h-0 flex-1 divide-y divide-[#EAEFF8] overflow-y-auto overscroll-contain">
          {!loaded ? (
            <li className="px-6 py-12 text-center text-sm text-[#607096]">{t("adminNotify.loading")}</li>
          ) : items.length === 0 ? (
            <li className="px-6 py-12 text-center text-sm text-[#607096]">{t("adminNotify.empty")}</li>
          ) : (
            items.map((item) => {
              const { Icon, color, tint } = SEVERITY[severityOf(item)];
              const link = linkOf(item);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!item.read) void markRead(item.id);
                      close();
                      if (link) router.push(link);
                    }}
                    className={`flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-[#F8FAFC] sm:px-6 ${
                      item.read ? "" : "bg-[#F5F8FF]"
                    }`}
                  >
                    <span className={`grid size-10 shrink-0 place-items-center rounded-2xl ${tint}`}>
                      <Icon className={`size-5 ${color}`} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[15px] leading-snug text-[#14244B] ${item.read ? "font-medium" : "font-bold"}`}>
                        {item.title}
                      </span>
                      {item.message ? (
                        <span className="mt-1 block text-sm leading-6 text-[#475569]">{item.message}</span>
                      ) : null}
                      <span className="mt-1.5 block text-xs text-[#8A98B8]">
                        {timeAgo(item.createdAt, now, t)}
                        {link ? ` · ${t("adminNotify.open")}` : ""}
                      </span>
                    </span>
                    {!item.read ? (
                      <span className="mt-2 size-2.5 shrink-0 rounded-full bg-[#204195]" aria-label={t("adminNotify.unread")} />
                    ) : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>

        {footer?.(close)}
      </div>
    </div>
  ) : null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={panelId}
        className="relative grid h-9 w-9 place-items-center rounded-full border border-[#DCE4F3] bg-white text-[#14244B] shadow-[0_2px_8px_rgba(20,36,75,0.08)] transition-colors hover:bg-[#F5F8FF]"
      >
        <RingIcon className={`size-4 ${unread ? "text-[#204195]" : ""}`} aria-hidden="true" />
        {unread ? (
          <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#C43B3B] px-1 text-[10px] font-bold leading-[18px] text-white tabular-nums">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>
      {/* Rendered on body: a header with a transform or backdrop filter would otherwise trap the fixed overlay. */}
      {modal && typeof document !== "undefined" ? createPortal(modal, document.body) : null}
    </div>
  );
}
