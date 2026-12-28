import { afterEach, describe, expect, it, vi } from "vitest";
import { describeFailure, reportFailure } from "@/lib/report-failure";

afterEach(() => vi.restoreAllMocks());

function named(name: string, message: string, more: object = {}): Error {
  return Object.assign(new Error(message), { name }, more);
}

describe("describeFailure", () => {
  it("never repeats what a database error was saving", () => {
    const error = named("PrismaClientKnownRequestError", 'data: { firstName: "Ava", phone: "555" }', {
      code: "P2002",
      meta: { modelName: "Patient" },
    });
    expect(describeFailure(error)).toBe("PrismaClientKnownRequestError P2002 Patient");
  });

  it("never repeats an email address a mail server refused", () => {
    const error = named("Error", "550 no mailbox ava@example.com", { code: "EENVELOPE", responseCode: 550 });
    expect(describeFailure(error)).toBe("Error EENVELOPE 550");
  });

  it("keeps the message of other errors", () => {
    expect(describeFailure(new Error("connect ECONNREFUSED"))).toBe("Error connect ECONNREFUSED");
    expect(describeFailure("a string")).toBe("unknown error");
  });
});

describe("reportFailure", () => {
  it("writes to the server log, except when someone simply isn't allowed", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    reportFailure("Sign-in", named("AuthorizationError", "FORBIDDEN"));
    expect(log).not.toHaveBeenCalled();
    reportFailure("Sign-in", new Error("no reply"));
    expect(log).toHaveBeenCalledWith("Sign-in failed: Error no reply");
  });
});
