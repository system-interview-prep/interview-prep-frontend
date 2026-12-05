"use client";

import { CloudUpload, FolderOpen, Loader2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";
import api from "@lib/apiClient";
import { userCvApi } from "@features/resume/services/userCv.service";

type Kind = "cv" | "jd";
type DocumentStatus = { id: string; status?: string };
type SelectedDocument = { file: File; record?: DocumentStatus; error?: string };

const cvFormats = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp";
const jdEndpoint = "/me/job-descriptions";
const fileLimit = 10 * 1024 * 1024;

function UploadField({
  label, formats, selected, status, disabled, vi, onPick,
}: {
  label: string;
  formats: string;
  selected?: SelectedDocument;
  status?: string;
  disabled: boolean;
  vi: boolean;
  onPick: (files: FileList) => void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <section className="min-w-0">
      <h2 className="mb-3 text-lg font-bold">{label}</h2>
      <div
        className={`flex min-h-52 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-4 py-6 text-center ${dragging ? "border-[#204195] bg-[#E6EEFF]" : "border-[#9CB4EE] bg-[#F4F7FF]"}`}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled && event.dataTransfer.types.includes("Files")) setDragging(true);
        }}
        onDragLeave={(event) => {
          const next = event.relatedTarget;
          if (!(next instanceof Node) || !event.currentTarget.contains(next)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!disabled) onPick(event.dataTransfer.files);
        }}
      >
        <CloudUpload className="size-11 text-[#7598E9]" aria-hidden="true" />
        <p className="max-w-full break-all font-semibold">
          {selected?.file.name ?? (vi ? "Kéo thả tệp vào đây" : "Drag and drop a file here")}
        </p>
        <label className="inline-flex items-center gap-2 rounded-xl border border-[#9CB4EE] bg-white px-4 py-2 text-sm font-semibold text-[#204195] focus-within:ring-2 focus-within:ring-[#204195] has-disabled:opacity-50">
          <FolderOpen className="size-5" aria-hidden="true" />
          <span>{selected ? (vi ? "Đổi tệp" : "Change file") : (vi ? "Chọn tệp từ máy" : "Choose a file")}</span>
          <input
            type="file" className="sr-only" accept={formats} disabled={disabled}
            aria-label={vi ? `Chọn tệp ${label}` : `Choose ${label} file`}
            onChange={(event) => {
              if (event.currentTarget.files?.length) onPick(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
        </label>
        <p className="text-xs text-[#607096]">{vi ? "Tối đa 10 MB" : "Up to 10 MB"}</p>
      </div>
      {status && <p role="status" className="mt-2 text-sm text-[#607096]">{status}</p>}
      {selected?.error && <p role="alert" className="mt-2 text-sm text-red-700">{selected.error}</p>}
    </section>
  );
}

export function InterviewDocumentUpload({
  onUseSaved, onSelectionChange, onReady,
}: {
  onUseSaved: () => void;
  onSelectionChange: () => void;
  onReady: (candidateId: string, jobId: string) => Promise<void>;
}) {
  const { lang } = useLanguage();
  const vi = lang === "vi";
  const [documents, setDocuments] = useState<Partial<Record<Kind, SelectedDocument>>>({});
  const [inputErrors, setInputErrors] = useState<Partial<Record<Kind, string>>>({});
  const [busy, setBusy] = useState(false);
  const [contextError, setContextError] = useState(false);
  const activeRun = useRef<AbortController | null>(null);
  useEffect(() => () => activeRun.current?.abort(), []);

  const pickFile = (kind: Kind, files: FileList) => {
    const file = files[0];
    if (!file) return;
    onSelectionChange();
    setContextError(false);
    const formats = kind === "cv" ? cvFormats : `${cvFormats},.txt`;
    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    const valid = files.length === 1 && formats.split(",").includes(extension) && file.size > 0 && file.size <= fileLimit;
    setInputErrors((current) => ({
      ...current,
      [kind]: valid ? undefined : (vi ? "Chọn một tệp hợp lệ, tối đa 10 MB." : "Choose one valid file, up to 10 MB."),
    }));
    setDocuments((current) => ({ ...current, [kind]: valid ? { file } : undefined }));
  };

  const processDocuments = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (activeRun.current || !documents.cv || !documents.jd) return;
    const controller = new AbortController();
    activeRun.current = controller;
    setBusy(true);
    setContextError(false);

    const processDocument = async (kind: Kind, selected: SelectedDocument) => {
      let record = selected.record;
      const update = (error?: string) => {
        if (controller.signal.aborted) return;
        setDocuments((current) => ({ ...current, [kind]: { ...selected, record, error } }));
      };
      update();
      try {
        if (!record) {
          if (kind === "cv") {
            record = (await userCvApi.upload(selected.file)).data;
          } else {
            const payload = new FormData();
            payload.set("file", selected.file);
            record = (await api.post<DocumentStatus>(jdEndpoint, payload, { signal: controller.signal })).data;
          }
        } else if (record.status === "FAILED") {
          if (kind === "cv") {
            await userCvApi.reparse(record.id);
            record = { ...record, status: "PENDING" };
          } else {
            record = (await api.post<DocumentStatus>(`${jdEndpoint}/${encodeURIComponent(record.id)}/retry`,
              undefined, { signal: controller.signal })).data;
          }
        }
        update();
        const deadline = Date.now() + 3 * 60 * 1000;
        while (!controller.signal.aborted && record.status !== "DONE" && record.status !== "FAILED" && Date.now() < deadline) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 2500));
          if (controller.signal.aborted) return null;
          record = kind === "cv"
            ? (await userCvApi.get(record.id)).data
            : (await api.get<DocumentStatus>(`${jdEndpoint}/${encodeURIComponent(record.id)}`,
              { signal: controller.signal })).data;
          update();
        }
        if (record.status === "DONE") return record.id;
        update(record.status === "FAILED"
          ? (vi ? "Phân tích thất bại. Đổi tệp hoặc bấm Xử lý để thử lại." : "Analysis failed. Replace the file or select Process to retry.")
          : (vi ? "Tệp vẫn đang được phân tích. Bấm Xử lý để kiểm tra lại." : "The file is still processing. Select Process to check again."));
      } catch {
        update(vi ? "Không thể xử lý tệp. Vui lòng thử lại." : "Could not process the file. Please try again.");
      }
      return null;
    };

    try {
      const [candidateId, jobId] = await Promise.all([
        processDocument("cv", documents.cv),
        processDocument("jd", documents.jd),
      ]);
      if (candidateId && jobId && !controller.signal.aborted) {
        await onReady(candidateId, jobId);
      }
    } catch {
      if (!controller.signal.aborted) setContextError(true);
    } finally {
      if (!controller.signal.aborted) {
        activeRun.current = null;
        setBusy(false);
      }
    }
  };

  const statusFor = (kind: Kind) => {
    const selected = documents[kind];
    if (!selected || selected.error) return undefined;
    if (selected.record?.status === "DONE") return vi ? "Sẵn sàng" : "Ready";
    return busy ? (vi ? "Đang xử lý…" : "Processing…") : undefined;
  };

  return (
    <form onSubmit={(event) => void processDocuments(event)} className="space-y-6 rounded-2xl border border-[#DCE4F3] bg-white p-5 sm:p-6">
      <div className="grid gap-6 md:grid-cols-2">
        {(["cv", "jd"] as const).map((kind) => (
          <div key={kind} className="min-w-0">
            <UploadField label={kind === "cv" ? "Hồ sơ ứng viên (CV)" : (vi ? "Mô tả công việc (JD)" : "Job description (JD)")}
              formats={kind === "cv" ? cvFormats : `${cvFormats},.txt`}
              selected={documents[kind]} status={statusFor(kind)} disabled={busy} vi={vi}
              onPick={(files) => pickFile(kind, files)} />
            {inputErrors[kind] && <p role="alert" className="mt-2 text-sm text-red-700">{inputErrors[kind]}</p>}
          </div>
        ))}
      </div>
      <div className="flex flex-col items-center gap-3">
        <button type="submit" disabled={busy || !documents.cv || !documents.jd}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#204195] px-8 text-sm font-bold text-white hover:bg-[#183275] disabled:opacity-50">
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {busy ? (vi ? "Đang xử lý…" : "Processing…") : (vi ? "Xử lý" : "Process")}
        </button>
        {contextError && <p role="alert" className="text-sm text-red-700">
          {vi ? "Không thể tải kết quả phân tích. Bấm Xử lý để thử lại." : "Could not load the results. Select Process to retry."}
        </p>}
        <button type="button" disabled={busy} onClick={onUseSaved}
          className="text-sm font-semibold text-[#204195] hover:underline disabled:opacity-50">
          {vi ? "Dùng CV và việc làm có sẵn" : "Use an existing CV and job"}
        </button>
      </div>
    </form>
  );
}
