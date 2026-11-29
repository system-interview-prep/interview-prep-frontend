import { describe, expect, it } from "vitest";

import { resolveInterviewAccessToken } from "../aiService";

describe("resolveInterviewAccessToken", () => {
  it("uses the one localStorage token", () => {
    expect(resolveInterviewAccessToken("local-token")).toBe("local-token");
  });

  it("returns null when there is no token (the cookie never carries one)", () => {
    expect(resolveInterviewAccessToken(null)).toBeNull();
    expect(resolveInterviewAccessToken("")).toBeNull();
    expect(resolveInterviewAccessToken("   ")).toBeNull();
  });
});
