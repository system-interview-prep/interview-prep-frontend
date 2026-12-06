import { describe, expect, it } from "vitest";
import { cursorPageNumbers } from "../CursorPagination";

describe("cursor pagination page numbers", () => {
  it("shows first, nearby, current and reachable next pages", () => {
    expect(cursorPageNumbers(1, true)).toEqual([1, 2]);
    expect(cursorPageNumbers(8, true)).toEqual([1, 7, 8, 9]);
  });

  it("omits a next number at the end of the cursor list", () => {
    expect(cursorPageNumbers(8, false)).toEqual([1, 7, 8]);
  });
});
