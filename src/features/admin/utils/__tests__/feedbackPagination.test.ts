import { describe, expect, it } from "vitest";
import { feedbackPageFromParam, feedbackPageHref, safeAdminReturnTo, withAdminReturnTo } from "../feedbackPagination";

describe("admin feedback pagination URL state", () => {
  it("restores a valid page number and falls back to page one", () => {
    expect(feedbackPageFromParam("8")).toBe(8);
    expect(feedbackPageFromParam("0")).toBe(1);
    expect(feedbackPageFromParam("bad")).toBe(1);
    expect(feedbackPageFromParam(null)).toBe(1);
  });

  it("updates only the page query and preserves other list state", () => {
    expect(feedbackPageHref("/admin/feedback", "status=open&page=3", 8))
      .toBe("/admin/feedback?status=open&page=8");
    expect(feedbackPageHref("/admin/feedback", "page=8", 1))
      .toBe("/admin/feedback");
  });

  it("carries a safe return URL through detail links", () => {
    const returnTo = "/admin/feedback?page=8";
    const detail = withAdminReturnTo("/admin/users/user-1", returnTo);
    expect(detail).toBe("/admin/users/user-1?returnTo=%2Fadmin%2Ffeedback%3Fpage%3D8");
    expect(safeAdminReturnTo(returnTo, "/admin/users")).toBe(returnTo);
    expect(safeAdminReturnTo("https://example.com", "/admin/users")).toBe("/admin/users");
  });
});
