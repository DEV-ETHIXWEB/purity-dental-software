import { describe, expect, it } from "vitest";
import { idleState } from "@/lib/idle";

describe("idleState", () => {
  it("asks one minute before signing out", () => {
    expect(idleState(13 * 60_000, 15)).toBe("active");
    expect(idleState(14 * 60_000, 15)).toBe("warning");
    expect(idleState(15 * 60_000 - 1, 15)).toBe("warning");
    expect(idleState(15 * 60_000, 15)).toBe("ended");
  });

  it("ends the session after a computer has been asleep past the limit", () => {
    expect(idleState(8 * 60 * 60_000, 15)).toBe("ended");
  });
});
