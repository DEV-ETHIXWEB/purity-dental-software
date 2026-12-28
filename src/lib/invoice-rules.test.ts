import { describe, expect, it } from "vitest";
import { checkInvoice, invoiceTotals, parseMoney } from "./invoice-rules";

const line = (over: object = {}) => ({ description: "Exam", quantity: 1, unitPriceCents: 12000, ...over });
const check = (lines: unknown, insuranceCents: unknown = 0) => checkInvoice({ lines, insuranceCents });

describe("parseMoney", () => {
  it.each([
    ["120", 12000],
    ["$1,250.50", 125050],
    [" 0.5 ", 50],
    ["19.99", 1999],
    ["1.15", 115],
  ])("reads %s", (text, cents) => expect(parseMoney(text)).toBe(cents));

  it.each(["", "-5", "abc", "1.234", "1e5", "12,34", "NaN", "Infinity"])("refuses %s", (text) =>
    expect(parseMoney(text)).toBeNull(),
  );
});

describe("invoiceTotals", () => {
  it("charges nothing extra by default", () => {
    expect(invoiceTotals(30000, 0, 0)).toMatchObject({ taxCents: 0, totalCents: 30000 });
  });
  it("takes insurance off before tax", () => {
    expect(invoiceTotals(30000, 10000, 825)).toMatchObject({ taxCents: 1650, totalCents: 21650 });
  });
  it("can be fully covered", () => {
    expect(invoiceTotals(30000, 30000, 825)).toMatchObject({ taxCents: 0, totalCents: 0 });
  });
});

describe("checkInvoice", () => {
  it("accepts a normal invoice and trims it", () => {
    const result = check([line({ description: "  Exam  ", tooth: "" })], 2000);
    expect(result).toEqual({
      ok: true,
      insuranceCents: 2000,
      lines: [{ description: "Exam", quantity: 1, unitPriceCents: 12000 }],
    });
  });
  it("allows a free item beside a paid one", () => {
    expect(check([line(), line({ unitPriceCents: 0 })]).ok).toBe(true);
  });
  it.each([
    ["no items", [], 0],
    ["not a list", "x", 0],
    ["a blank description", [line({ description: "  " })], 0],
    ["a negative price", [line({ unitPriceCents: -100 })], 0],
    ["a part cent", [line({ unitPriceCents: 10.5 })], 0],
    ["not a number", [line({ unitPriceCents: Number.NaN })], 0],
    ["no quantity", [line({ quantity: 0 })], 0],
    ["a huge quantity", [line({ quantity: 101 })], 0],
    ["a zero total", [line({ unitPriceCents: 0 })], 0],
    ["negative insurance", [line()], -1],
    ["more insurance than the bill", [line()], 12001],
    ["null items", [null], 0],
  ])("refuses %s", (_name, lines, insurance) => expect(check(lines, insurance).ok).toBe(false));
});
