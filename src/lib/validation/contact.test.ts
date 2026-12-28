import { describe, expect, it } from "vitest";
import { isEmail, isPhone } from "./contact";

describe("isPhone", () => {
  it.each(["(555) 010-3344", "+44 20 7946 0958", "555.010.3344", "5550103344 x21", "555 010 3344 ext. 5"])(
    "accepts %s",
    (value) => expect(isPhone(value)).toBe(true),
  );
  it.each(["", "abc", "12345", "call me", "555-010-3344 x", "1234567890123456", "555 010 33a4"])(
    "refuses %j",
    (value) => expect(isPhone(value)).toBe(false),
  );
});

describe("isEmail", () => {
  it.each(["sarah@example.com", "a.b+c@clinic.co.uk"])("accepts %s", (value) =>
    expect(isEmail(value)).toBe(true),
  );
  it.each(["", "sarah", "sarah@", "sarah@example", "sa rah@example.com", "a@b.c"])(
    "refuses %j",
    (value) => expect(isEmail(value)).toBe(false),
  );
});
