import { describe, expect, it } from "vitest";
import { allergyStatus, entriesError, parseEntries } from "./medical-history";

describe("parseEntries", () => {
  it("reads one entry per line, tidied, without repeats", () => {
    expect(parseEntries("  Penicillin   allergy \r\n\nLatex\npenicillin allergy\n")).toEqual([
      "Penicillin allergy",
      "Latex",
    ]);
  });

  it("keeps a comma inside an entry", () => {
    expect(parseEntries("Lisinopril 10mg, once daily")).toEqual(["Lisinopril 10mg, once daily"]);
  });

  it("is empty for blank text", () => {
    expect(parseEntries(" \n ")).toEqual([]);
  });
});

describe("entriesError", () => {
  it("accepts an ordinary list and rejects an unreasonable one", () => {
    expect(entriesError(["Latex"])).toBeNull();
    expect(entriesError(["x".repeat(121)])).toMatch(/120/);
    expect(entriesError(Array.from({ length: 31 }, (_, i) => `a${i}`))).toMatch(/30/);
  });
});

describe("allergyStatus", () => {
  it("never confuses 'no allergies' with 'nobody asked'", () => {
    const now = new Date();
    expect(allergyStatus({ medicalAlerts: ["Latex"], medicalReviewedAt: null })).toBe("alerts");
    expect(allergyStatus({ medicalAlerts: [], medicalReviewedAt: now })).toBe("none");
    expect(allergyStatus({ medicalAlerts: [], medicalReviewedAt: null })).toBe("unknown");
  });
});
