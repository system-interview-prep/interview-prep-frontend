// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { InterviewDocumentUpload } from "../InterviewDocumentUpload";

const { cvUpload, jdPost, jdGet } = vi.hoisted(() => ({
  cvUpload: vi.fn(), jdPost: vi.fn(), jdGet: vi.fn(),
}));

vi.mock("@/i18n/LanguageProvider", () => ({ useLanguage: () => ({ lang: "vi" }) }));
vi.mock("@features/resume/services/userCv.service", () => ({ userCvApi: { upload: cvUpload } }));
vi.mock("@lib/apiClient", () => ({ default: { post: jdPost, get: jdGet } }));

it("waits for both documents and retries the failed JD without uploading the CV again", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onReady = vi.fn().mockResolvedValue(undefined);
  cvUpload.mockResolvedValue({ data: { id: "cv1", status: "DONE" } });
  jdPost
    .mockResolvedValueOnce({ data: { id: "jd1", status: "FAILED" } })
    .mockResolvedValueOnce({ data: { id: "jd1", status: "PENDING" } });
  jdGet.mockResolvedValue({ data: { id: "jd1", status: "DONE" } });

  try {
    await act(async () => root.render(
      <InterviewDocumentUpload onUseSaved={vi.fn()} onSelectionChange={vi.fn()} onReady={onReady} />,
    ));
    const submit = container.querySelector<HTMLButtonElement>("button[type=submit]")!;
    expect(submit.disabled).toBe(true);
    const inputs = container.querySelectorAll<HTMLInputElement>("input[type=file]");
    await act(async () => {
      for (const [index, name] of ["cv.pdf", "jd.txt"].entries()) {
        Object.defineProperty(inputs[index], "files", { value: [new File(["data"], name)] });
        inputs[index].dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    expect(submit.disabled).toBe(false);
    await act(async () => submit.click());
    expect(onReady).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Phân tích thất bại");

    await act(async () => {
      submit.click();
      await vi.advanceTimersByTimeAsync(2500);
    });
    expect(cvUpload).toHaveBeenCalledTimes(1);
    expect(jdPost).toHaveBeenLastCalledWith("/me/job-descriptions/jd1/retry", undefined, expect.anything());
    expect(onReady).toHaveBeenCalledWith("cv1", "jd1");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
