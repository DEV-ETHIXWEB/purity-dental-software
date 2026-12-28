import { describe, expect, it } from "vitest";
import { safeReturnPath } from "@/lib/auth/return-path";

describe("safeReturnPath", () => {
  it("keeps a page of this site", () => {
    expect(safeReturnPath("/patients/abc?tab=notes")).toBe("/patients/abc?tab=notes");
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "javascript:alert(1)",
    "/",
    "/login",
    "/api/session",
    "",
    null,
  ])("drops %j", (value) => {
    expect(safeReturnPath(value)).toBeNull();
  });
});
