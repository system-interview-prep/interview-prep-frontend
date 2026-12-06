"use client";

import axios from "axios";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { JobInterviewCvModal } from "@features/user-dashboard/components/JobInterviewCvModal";
import { useLanguage } from "@/i18n/LanguageProvider";
import { jobProfileApi, type JobProfile } from "@features/admin/services/jobProfile.service";
import AdminPageHeader from "@features/admin/components/primitives/AdminPageHeader";
import JobDescriptionStructuredView from "@features/admin/components/job-description/JobDescriptionStructuredView";
import { isProbablyEnglishJobDescription } from "@features/user-dashboard/utils/job-description-language";
import {
  BrowserTranslationUnavailable,
  translateEnglishToVietnameseInBrowser,
} from "@features/user-dashboard/utils/browser-translator";
import { safeListReturnTo } from "@/utils/listReturnNavigation";

export default function UserJobDetailView() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <UserJobDetail key={id} id={id} />;
}

function UserJobDetail({ id }: { id: string }) {
  const searchParams = useSearchParams();
  const returnHref = safeListReturnTo(searchParams.get("returnTo"), "/dashboard/jobs", "/dashboard/jobs");
  const { t, lang } = useLanguage();
  const [profile, setProfile] = useState<JobProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cvModalOpen, setCvModalOpen] = useState(false);
  const [translatedDescription, setTranslatedDescription] = useState<string | null>(null);
  const [showTranslation, setShowTranslation] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const { data } = await jobProfileApi.get(id);
        if (!cancelled) {
          if (data.status !== "ACTIVE") {
            setError(t("admin.jobProfile.detail.notFound"));
            setProfile(null);
          } else {
            setProfile(data);
            setTranslatedDescription(null);
            setShowTranslation(false);
            setTranslationError(null);
          }
        }
      } catch (e: unknown) {
        if (!cancelled) {
          const notFound = axios.isAxiosError(e) && e.response?.status === 404;
          setError(
            notFound ? t("admin.jobProfile.detail.notFound") : t("admin.jobProfile.error.load")
          );
          setProfile(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, t]);

  if (loading) {
    return (
      <div className="space-y-5" role="status" aria-label={t("admin.jobProfile.loading")}>
        <div className="h-64 animate-pulse rounded-2xl bg-[#F0F4FC]/60 motion-reduce:animate-none" />
        <div className="h-80 animate-pulse rounded-2xl bg-[#F0F4FC] motion-reduce:animate-none" />
      </div>
    );
  }

  if (error && !profile) {
    return (
      <div className="flex min-w-0 flex-col items-center rounded-2xl bg-white px-6 py-12 text-center border border-[#DCE4F3]">
        <p className="mt-4 max-w-md text-sm leading-6 text-[#C43B3B]" role="alert">
          {error}
        </p>
        <Link
          href={returnHref}
          className="mt-5 inline-flex h-10 items-center rounded-xl bg-[#204195] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#183275]"
        >
          <span aria-hidden="true" className="mr-1.5">←</span>
          <span>{t("userDash.jobProfiles.detailBack")}</span>
        </Link>
      </div>
    );
  }

  if (!profile) return null;

  const originalDescription = String(profile.description || "").trim();
  const canTranslate = isProbablyEnglishJobDescription(originalDescription);
  const updatedIso = profile.updatedAt ?? profile.createdAt;
  const updatedLabel = updatedIso
    ? new Date(updatedIso).toLocaleString(lang === "vi" ? "vi-VN" : "en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;

  const toggleTranslation = async () => {
    if (translatedDescription) {
      setShowTranslation((current) => !current);
      setTranslationError(null);
      return;
    }
    setTranslating(true);
    setTranslationError(null);
    try {
      const translated = await translateEnglishToVietnameseInBrowser(originalDescription);
      setTranslatedDescription(translated);
      setShowTranslation(true);
    } catch (translationFailure: unknown) {
      setTranslationError(
        t(translationFailure instanceof BrowserTranslationUnavailable
          ? "userDash.jobProfiles.translationUnsupported"
          : "userDash.jobProfiles.translationFailed")
      );
    } finally {
      setTranslating(false);
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <AdminPageHeader
        title={profile.title}
        description={
          updatedLabel ? `${t("userDash.jobProfiles.detailUpdated")}: ${updatedLabel}` : undefined
        }
        breadcrumbs={[
          { label: t("userDash.jobProfiles.detailBack"), href: returnHref },
          { label: profile.title },
        ]}
        primaryAction={
          <button
            type="button"
            onClick={() => setCvModalOpen(true)}
            className="inline-flex min-h-10 items-center rounded-full bg-[#204195] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#183275]"
          >
            {t("userDash.jobProfiles.interviewNow")}
          </button>
        }
      />

      <JobDescriptionStructuredView
        profile={profile}
        candidate
        translatedDescription={showTranslation ? translatedDescription : null}
        descriptionControls={canTranslate && (
          <div className="mb-3 space-y-2">
            <button
              type="button"
              onClick={() => void toggleTranslation()}
              disabled={translating}
              className="inline-flex min-h-9 items-center rounded-full border border-[#DCE4F3] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#204195] transition-colors hover:bg-[#F0F4FC] disabled:cursor-wait disabled:opacity-60"
            >
              {translating
                ? t("userDash.jobProfiles.translating")
                : showTranslation
                  ? t("userDash.jobProfiles.showOriginal")
                  : t("userDash.jobProfiles.translateVi")}
            </button>
            {translationError && (
              <p className="rounded-xl bg-[#FFF8E6] px-3 py-2 text-xs text-[#8A5A00]" role="alert">
                {translationError}
              </p>
            )}
          </div>
        )}
      />

      <JobInterviewCvModal
        open={cvModalOpen}
        jobTitle={profile.title}
        jobProfileId={profile.id}
        onClose={() => setCvModalOpen(false)}
      />
    </div>
  );
}
