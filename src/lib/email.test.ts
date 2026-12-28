import { describe, expect, it } from "vitest";
import { escapeHtml, mustEncrypt } from "@/lib/email";

describe("mustEncrypt", () => {
  it("lets only a mail server on this computer go without encryption", () => {
    expect(mustEncrypt("smtp://127.0.0.1:5313")).toBe(false);
    expect(mustEncrypt("smtp://user:pass@localhost:1025/")).toBe(false);
    expect(mustEncrypt("smtp://user:pass@smtp.example.com:587")).toBe(true);
    expect(mustEncrypt("smtps://smtp.example.com:465")).toBe(true);
    // Names made to look local.
    expect(mustEncrypt("smtp://localhost.example.com:587")).toBe(true);
    expect(mustEncrypt("smtp://localhost:pass@smtp.example.com")).toBe(true);
  });
});

describe("escapeHtml", () => {
  it("keeps a name from becoming part of the page", () => {
    expect(escapeHtml(`<a href="x">Tom & Jo</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;Tom &amp; Jo&lt;/a&gt;");
  });
});
