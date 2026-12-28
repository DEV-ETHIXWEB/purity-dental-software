import { describe, expect, it } from "vitest";
import { isSubmissionId, newSubmissionId } from "./submission-id";

describe("submission ids", () => {
  it("makes a different, valid id each time", () => {
    const ids = Array.from({ length: 50 }, newSubmissionId);
    expect(new Set(ids).size).toBe(50);
    expect(ids.every(isSubmissionId)).toBe(true);
  });

  it("rejects anything else a request might carry", () => {
    for (const bad of [undefined, null, "", "abc", 42, "g".repeat(32), "a".repeat(33)]) {
      expect(isSubmissionId(bad)).toBe(false);
    }
  });
});
