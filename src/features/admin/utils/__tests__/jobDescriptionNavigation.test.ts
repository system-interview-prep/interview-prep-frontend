import { describe, expect, it } from "vitest";
import { jobDescriptionDetailHref, jobDescriptionListHref } from "../jobDescriptionNavigation";

describe("jobDescriptionListHref", () => {
  it("returns to the same JD list page after leaving detail", () => {
    expect(jobDescriptionListHref("4")).toBe("/admin/job-descriptions?page=4");
  });

  it("keeps the canonical list URL for page one or invalid input", () => {
    expect(jobDescriptionListHref("1")).toBe("/admin/job-descriptions");
    expect(jobDescriptionListHref("invalid")).toBe("/admin/job-descriptions");
    expect(jobDescriptionListHref(null)).toBe("/admin/job-descriptions");
  });

  it("carries the current page from both grid and table detail links", () => {
    expect(jobDescriptionDetailHref("jd/123", 8)).toBe("/admin/job-descriptions/jd%2F123?fromPage=8");
  });
});
