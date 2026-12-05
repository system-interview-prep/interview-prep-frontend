"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Activity, FileQuestion, ListOrdered, LogOut, Menu, Tags, UserRound, X } from "lucide-react";
import { useEffect, useState } from "react";
import { BrandLogo } from "@components/shared/BrandLogo";
import { useLanguage } from "@/i18n/LanguageProvider";
import { formatUserRole } from "@/i18n/roles";
import { useAuthProfile } from "@features/auth/hooks/useAuthProfile";
import { performClientLogout } from "@features/auth/services/auth.service";
import { hasQuestionBankRole, isFullAdmin } from "@features/admin/access";

const NAV = [
  { href: "/expert/dashboard", label: "Giám sát Agent", Icon: Activity },
  { href: "/expert/question-bank", label: "Ngân hàng câu hỏi", Icon: FileQuestion },
  { href: "/expert/rubrics", label: "Rubric", Icon: ListOrdered },
  { href: "/expert/interview-blueprints", label: "Blueprint phỏng vấn", Icon: ListOrdered },
  { href: "/expert/taxonomy", label: "Taxonomy", Icon: Tags },
];

function initials(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : value.slice(0, 2)).toUpperCase() || "E";
}

export default function ExpertPortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLanguage();
  const { profile, displayName } = useAuthProfile();
  const [mobileOpen, setMobileOpen] = useState(false);
  const allowed = Boolean(profile && (hasQuestionBankRole(profile.roles) || isFullAdmin(profile.roles)));

  useEffect(() => {
    if (pathname !== "/expert/login" && profile && !allowed) router.replace("/expert/login");
  }, [allowed, pathname, profile, router]);

  // The login page shares this route layout, but must render before a profile exists.
  if (pathname === "/expert/login") return <>{children}</>;

  if (!profile || !allowed) {
    return <div className="min-h-screen bg-[#F7F9FD] p-8"><div className="mx-auto h-10 max-w-5xl animate-pulse rounded-xl bg-white" /></div>;
  }

  const nav = (onNavigate?: () => void) => (
    <nav aria-label="Điều hướng chuyên gia" className="space-y-1">
      {NAV.map(({ href, label, Icon }) => {
        const active = href === "/expert/dashboard"
          ? pathname.startsWith("/expert/dashboard") || pathname.startsWith("/expert/agent-monitor")
          : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${active ? "bg-[#EEF2FD] font-semibold text-[#204195]" : "text-[#526486] hover:bg-[#F3F6FC] hover:text-[#14244B]"}`}
          >
            <Icon size={17} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );

  const accountFooter = (onNavigate?: () => void) => (
    <div className="shrink-0 space-y-2 border-t border-[#EAEFF8] bg-white p-3">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#DCE4F3] bg-[#F8FAFC] p-1.5 transition-colors hover:border-[#C5D2E7] hover:bg-[#FAFBFE]">
        <Link
          href="/expert/profile"
          onClick={onNavigate}
          className="group flex min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-xl p-1"
          aria-label={`${t("expert.profile.title")}: ${displayName}`}
          title={displayName}
        >
          {profile.picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.picture} alt="" className="size-10 shrink-0 rounded-full border border-[#DCE4F3] object-cover" />
          ) : (
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#204195] text-sm font-bold text-white">{initials(displayName || profile.email || "Expert")}</span>
          )}
          <span className="min-w-0 flex-1 text-left">
            <span className="block truncate text-xs font-bold text-[#14244B] transition-colors group-hover:text-[#204195]">{displayName || "Chuyên gia"}</span>
            <span className="mt-0.5 flex items-center gap-1 truncate text-[10px] font-semibold text-[#204195]">
              <UserRound className="size-3 shrink-0" aria-hidden="true" />
              {formatUserRole(profile.roles?.[0] || "QUESTION_AUTHOR", t)}
            </span>
          </span>
        </Link>
        <button type="button" onClick={() => { onNavigate?.(); performClientLogout("/expert/login"); }} className="grid size-8 shrink-0 place-items-center rounded-full text-[#607096] transition-colors hover:bg-red-50 hover:text-red-700" title="Đăng xuất" aria-label="Đăng xuất">
          <LogOut size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F9FD] text-[#14244B]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[#E3E9F5] bg-white p-4 md:flex md:flex-col">
        <Link href="/expert/dashboard" className="mb-8 flex items-center gap-2.5 rounded-xl px-1 py-2">
          <BrandLogo size={38} />
          <span>
            <span className="block font-display text-sm font-bold tracking-[0.08em]">INTERVIA</span>
            <span className="text-[11px] text-[#607096]">Workspace chuyên gia</span>
          </span>
        </Link>
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-[#8A98B8]">Agent & câu hỏi</p>
        {nav()}
        <div className="mt-auto">{accountFooter()}</div>
      </aside>

      {mobileOpen && <button type="button" aria-label="Đóng menu" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-[#14244B]/30 md:hidden" />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-white p-4 shadow-xl transition-transform md:hidden ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="mb-7 flex items-center justify-between">
          <Link href="/expert/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-2"><BrandLogo size={34} /><span className="text-sm font-bold">INTERVIA · Chuyên gia</span></Link>
          <button type="button" aria-label="Đóng menu" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-[#F3F6FC]"><X size={18} /></button>
        </div>
        {nav(() => setMobileOpen(false))}
        <div className="mt-auto -mx-4">{accountFooter(() => setMobileOpen(false))}</div>
      </aside>

      <div className="min-h-screen md:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-[#E3E9F5] bg-white/95 px-4 backdrop-blur sm:px-6">
          <button type="button" aria-label="Mở menu" onClick={() => setMobileOpen(true)} className="rounded-lg p-2 hover:bg-[#F3F6FC] md:hidden"><Menu size={19} /></button>
          <span className="text-xs font-semibold text-[#607096]">Chuyên gia phỏng vấn</span>
          <span className="ml-auto max-w-[45%] truncate text-xs font-medium text-[#33446B]">{displayName}</span>
        </header>
        <main className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
