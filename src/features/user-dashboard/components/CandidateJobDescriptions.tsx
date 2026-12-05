"use client";

import axios from "axios";
import { CloudUpload, FileText, FolderOpen, Upload } from "lucide-react";
import { useEffect, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import api from "@lib/apiClient";
import { useLanguage } from "@/i18n/LanguageProvider";
import { jobProfileApi, type JobProfile } from "@features/admin/services/jobProfile.service";
import JobDescriptionStructuredView from "@features/admin/components/job-description/JobDescriptionStructuredView";
import { JobInterviewCvModal } from "./JobInterviewCvModal";

type CandidateJob = {
  id: string;
  title: string;
  filename: string;
  status: "PENDING" | "PROCESSING" | "DONE" | "FAILED";
};

const endpoint = "/me/job-descriptions";
const maxTextLength = 10_000;
const maxFileSize = 10 * 1024 * 1024;
const acceptedFiles = ".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp";
const button = "rounded-xl border border-[#DCE4F3] px-4 py-2 text-sm font-semibold text-[#204195] disabled:opacity-50";
const saveButton = "self-end rounded-xl bg-[#204195] px-4 py-2 text-sm font-semibold text-white hover:bg-[#183275] disabled:opacity-50";

export default function CandidateJobDescriptions({ emptyState }: { emptyState?: ReactNode }) {
  const { lang } = useLanguage();
  const vi = lang === "vi";
  const [items, setItems] = useState<CandidateJob[]>([]);
  const [offset, setOffset] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [actionError, setActionError] = useState("");
  const [detail, setDetail] = useState<JobProfile | null>(null);
  const [selection, setSelection] = useState<{ job: CandidateJob; interview: boolean } | null>(null);
  const waiting = items.some((item) => item.status === "PENDING" || item.status === "PROCESSING");

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const { data } = await api.get<{ items: CandidateJob[]; nextOffset: number | null }>(endpoint, {
          params: { offset }, signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setItems(data.items);
          setNextOffset(data.nextOffset);
          setLoadError(false);
          setHasLoaded(true);
        }
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      }
    };
    void load();
    const timer = waiting ? window.setInterval(() => void load(), 4000) : undefined;
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [offset, refresh, waiting]);

  const pickFile = (files: FileList | null) => {
    if (busy || !files?.length) return;
    const chosen = files[0];
    const suffix = chosen.name.slice(chosen.name.lastIndexOf(".")).toLowerCase();
    if (files.length > 1 || !acceptedFiles.split(",").includes(suffix)) {
      setFile(null);
      setActionError(vi ? "Chọn một tệp JD có định dạng được hỗ trợ." : "Choose one supported JD file.");
      return;
    }
    if (chosen.size > maxFileSize) {
      setFile(null);
      setActionError(vi ? "Tệp vượt quá 10 MB." : "The file exceeds 10 MB.");
      return;
    }
    setActionError("");
    setFile(chosen);
  };

  const dropFile = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    pickFile(event.dataTransfer.files);
  };

  const save = async (event: FormEvent<HTMLFormElement>, mode: "file" | "text") => {
    event.preventDefault();
    if (busy || (mode === "file" ? !file : !source.trim())) return;
    const form = event.currentTarget;
    setBusy(true);
    setActionError("");
    const payload = new FormData();
    if (mode === "file" && file) payload.set("file", file);
    else payload.set("text", source.trim());
    try {
      const { data } = await api.post<CandidateJob>(endpoint, payload);
      form.reset();
      if (mode === "file") setFile(null);
      else setSource("");
      setItems((current) => [data, ...current.filter((item) => item.id !== data.id)]);
      setOffset(0);
      setRefresh((value) => value + 1);
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      setActionError(status === 413
        ? (vi ? "Tệp vượt quá 10 MB." : "The file exceeds 10 MB.")
        : status === 422
          ? (vi ? "Tệp hoặc nội dung JD không hợp lệ." : "The JD file or text is invalid.")
          : (vi ? "Không thể lưu JD. Vui lòng thử lại." : "Could not save the JD. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const act = async (job: CandidateJob) => {
    setBusy(true);
    setActionError("");
    try {
      if (job.status === "FAILED") {
        const { data } = await api.post<CandidateJob>(`${endpoint}/${job.id}/retry`);
        setItems((current) => current.map((item) => item.id === job.id ? data : item));
        setRefresh((value) => value + 1);
      } else {
        const { data } = await jobProfileApi.get(job.id);
        setDetail(data);
      }
    } catch {
      setActionError(vi ? "Không thể xử lý JD. Vui lòng thử lại." : "Could not load or retry the JD.");
    } finally {
      setBusy(false);
    }
  };

  const labels = vi
    ? { PENDING: "Đang chờ phân tích", PROCESSING: "Đang phân tích", DONE: "Sẵn sàng", FAILED: "Phân tích thất bại" }
    : { PENDING: "Waiting for analysis", PROCESSING: "Analyzing", DONE: "Ready", FAILED: "Analysis failed" };
  const statusStyles = {
    PENDING: "bg-amber-50 text-amber-800",
    PROCESSING: "bg-amber-50 text-amber-800",
    DONE: "bg-emerald-50 text-emerald-800",
    FAILED: "bg-red-50 text-red-700",
  };

  return (
    <>
      <section className="space-y-5 rounded-2xl border border-[#DCE4F3] bg-white p-4 sm:p-5 lg:p-6">
        <h2 className="text-xl font-bold text-[#14244B]">{vi ? "Mô tả công việc tự nhập" : "Your job descriptions"}</h2>
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)] lg:gap-6">
          <form className="min-w-0" onSubmit={(event) => void save(event, "file")}>
            <div className="mb-3 flex min-h-14 items-start gap-3 px-2">
              <Upload className="mt-0.5 size-6 shrink-0 text-[#204195]" aria-hidden="true" />
              <div>
                <h3 className="text-lg font-bold text-[#14244B]">{vi ? "Tải tệp JD" : "Upload JD file"}</h3>
                <p className="mt-0.5 text-sm text-[#607096]">
                  {vi ? "Hỗ trợ PDF, DOCX, TXT (tối đa 10 MB)" : "PDF, DOCX, TXT (up to 10 MB)"}
                </p>
              </div>
            </div>
            <div
              className={`flex min-h-48 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-5 text-center transition-colors ${dragging ? "border-[#204195] bg-[#E6EEFF]" : "border-[#9CB4EE] bg-[#F4F7FF]"}`}
              onDragOver={(event) => {
                event.preventDefault();
                if (!busy && event.dataTransfer.types.includes("Files")) setDragging(true);
              }}
              onDragLeave={(event) => {
                const next = event.relatedTarget;
                if (!(next instanceof Node) || !event.currentTarget.contains(next)) setDragging(false);
              }}
              onDrop={dropFile}
            >
              <CloudUpload className="size-12 text-[#7598E9]" aria-hidden="true" />
              <p className="max-w-full break-words font-semibold text-[#14244B]" aria-live="polite">
                {file?.name ?? (vi ? "Kéo thả tệp vào đây" : "Drag and drop a file here")}
              </p>
              {!file && <p className="text-sm text-[#607096]">{vi ? "hoặc" : "or"}</p>}
              <div className="flex flex-wrap items-center justify-center gap-2">
                <label className={`inline-flex items-center gap-2 border-[#9CB4EE] bg-white/70 focus-within:ring-2 focus-within:ring-[#204195] ${button} ${busy ? "opacity-50" : "cursor-pointer"}`}>
                  <FolderOpen className="size-5" aria-hidden="true" />
                  {file ? (vi ? "Đổi tệp" : "Change file") : (vi ? "Chọn tệp từ máy" : "Choose a file")}
                  <input className="sr-only" type="file" disabled={busy} accept={acceptedFiles}
                    onChange={(event) => {
                      pickFile(event.currentTarget.files);
                      event.currentTarget.value = "";
                    }} />
                </label>
                {file && <button type="submit" disabled={busy} className={saveButton}>{vi ? "Lưu JD" : "Save JD"}</button>}
              </div>
            </div>
          </form>

          <div className="relative flex min-h-8 items-center justify-center self-stretch md:pt-10" aria-hidden="true">
            <div className="absolute inset-x-0 top-1/2 h-px bg-[#DCE4F3] md:inset-x-auto md:bottom-1 md:top-2 md:h-auto md:w-px" />
            <span className="relative rounded-full bg-[#ECF1FA] px-3 py-1 text-sm font-semibold text-[#607096]">
              {vi ? "Hoặc" : "Or"}
            </span>
          </div>

          <form className="flex min-w-0 flex-col" onSubmit={(event) => void save(event, "text")}>
            <label htmlFor="candidate-jd-text" className="mb-3 flex min-h-14 items-start gap-3 px-2">
              <FileText className="mt-0.5 size-6 shrink-0 text-[#204195]" aria-hidden="true" />
              <span>
                <span className="block text-lg font-bold text-[#14244B]">{vi ? "Dán nội dung JD" : "Paste JD text"}</span>
                <span className="mt-0.5 block text-sm text-[#607096]">
                  {vi ? "Dán trực tiếp mô tả công việc vào ô bên dưới" : "Paste the job description into the field below"}
                </span>
              </span>
            </label>
            <div className="flex min-h-48 flex-col rounded-2xl border border-[#CDD9ED] focus-within:ring-2 focus-within:ring-[#204195]">
              <textarea id="candidate-jd-text"
                className="min-h-36 flex-1 resize-y rounded-t-2xl px-4 pt-3 text-[#14244B] outline-none placeholder:text-[#607096]"
                placeholder={vi ? "Nhập hoặc dán mô tả công việc (JD) tại đây..." : "Enter or paste the job description here..."}
                aria-describedby="candidate-jd-text-count"
                value={source} required maxLength={maxTextLength} disabled={busy}
                onChange={(event) => setSource(event.target.value)} />
              <p id="candidate-jd-text-count" className="px-4 pb-3 pt-1 text-right text-sm tabular-nums text-[#607096]">
                {source.length.toLocaleString(vi ? "vi-VN" : "en-US")} / {maxTextLength.toLocaleString(vi ? "vi-VN" : "en-US")}
              </p>
            </div>
            {source.trim() && <button type="submit" disabled={busy} className={`mt-2 ${saveButton}`}>{vi ? "Lưu JD" : "Save JD"}</button>}
          </form>
        </div>
        {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
      </section>
      {loadError && (
        <button type="button" className={button} onClick={() => setRefresh((value) => value + 1)}>
          {vi ? "Tải lại danh sách JD" : "Reload job descriptions"}
        </button>
      )}
      {hasLoaded && !loadError && items.length === 0 && emptyState}
      <div className="grid grid-cols-1 gap-5 empty:hidden sm:grid-cols-2 xl:grid-cols-3" aria-live="polite">
        {items.map((job) => (
          <article key={job.id} className="flex h-full min-w-0 flex-col justify-between gap-4 rounded-2xl border border-[#DCE4F3] bg-white p-5 shadow-2xs">
            <div className="flex items-start gap-3">
              <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#EEF2FD] text-[#204195]">
                <FileText className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-2">
                <h3 className="break-words font-bold text-[#14244B]">{job.title || job.filename}</h3>
                <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[job.status]}`}>
                  {labels[job.status]}
                </span>
              </div>
            </div>
            {(job.status === "DONE" || job.status === "FAILED") && (
              <div className="flex flex-wrap gap-2 border-t border-[#DCE4F3] pt-4">
                {job.status === "FAILED" && (
                  <button type="button" disabled={busy} className={button} onClick={() => void act(job)}>
                    {vi ? "Thử lại" : "Retry"}
                  </button>
                )}
                {job.status === "DONE" && (
                  <>
                    <button type="button" disabled={busy} className={button} onClick={() => void act(job)}>
                      {vi ? "Xem JD" : "View JD"}
                    </button>
                    <button type="button" className={button} onClick={() => setSelection({ job, interview: false })}>
                      {vi ? "So khớp với CV" : "Match with CV"}
                    </button>
                    <button type="button" className={saveButton} onClick={() => setSelection({ job, interview: true })}>
                      {vi ? "Bắt đầu phỏng vấn" : "Start interview"}
                    </button>
                  </>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
      {(offset > 0 || nextOffset !== null) && (
        <div className="flex gap-2">
          <button type="button" className={button} disabled={offset === 0}
            onClick={() => setOffset((value) => Math.max(0, value - 24))}>{vi ? "Trang trước" : "Previous"}</button>
          <button type="button" className={button} disabled={nextOffset === null}
            onClick={() => nextOffset !== null && setOffset(nextOffset)}>{vi ? "Trang sau" : "Next"}</button>
        </div>
      )}
      {detail && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-[#14244B]">{detail.title}</h3>
            <button type="button" className={button} onClick={() => setDetail(null)}>{vi ? "Đóng" : "Close"}</button>
          </div>
          <JobDescriptionStructuredView profile={detail} candidate />
        </div>
      )}
      {selection && (
        <JobInterviewCvModal open jobProfileId={selection.job.id} jobTitle={selection.job.title || selection.job.filename}
          openInterviewAfterMatch={selection.interview} onClose={() => setSelection(null)} />
      )}
    </>
  );
}
