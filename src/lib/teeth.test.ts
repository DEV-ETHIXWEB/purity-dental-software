import { describe, expect, it } from "vitest";
import { describeTooth, quadrantOf, toothNumber } from "./teeth";

describe("toothNumber", () => {
  it("reads the numbers a chart uses", () => {
    expect(toothNumber("#14")).toBe(14);
    expect(toothNumber("3")).toBe(3);
  });
  it("is null for areas and for teeth that don't exist", () => {
    expect(toothNumber("Full mouth")).toBeNull();
    expect(toothNumber("#0")).toBeNull();
    expect(toothNumber("#33")).toBeNull();
  });
});

describe("quadrantOf", () => {
  it.each([
    [1, "Upper Right"],
    [8, "Upper Right"],
    [9, "Upper Left"],
    [16, "Upper Left"],
    [17, "Lower Left"],
    [24, "Lower Left"],
    [25, "Lower Right"],
    [32, "Lower Right"],
  ])("puts #%i in the %s", (tooth, quadrant) => expect(quadrantOf(tooth)).toBe(quadrant));
});

describe("describeTooth", () => {
  it("names a tooth with its quadrant, and an area on its own", () => {
    expect(describeTooth({ tooth: "#14", quadrant: "Upper Left" })).toBe("Tooth #14 · Upper Left");
    expect(describeTooth({ tooth: "Full mouth", quadrant: "" })).toBe("Full mouth");
  });
});
