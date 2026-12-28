import { describe, expect, it } from "vitest";
import { contentsMatch } from "@/lib/file-contents";

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

describe("contentsMatch", () => {
  it("accepts real files", () => {
    expect(contentsMatch(bytes("\x89PNG\r\n\x1a\n...."), "image/png")).toBe(true);
    expect(contentsMatch(bytes("\xff\xd8\xff\xe0...."), "image/jpeg")).toBe(true);
    expect(contentsMatch(bytes("RIFF1234WEBPVP8 "), "image/webp")).toBe(true);
    expect(contentsMatch(bytes("%PDF-1.7\n"), "application/pdf")).toBe(true);
    expect(contentsMatch(bytes("\r\n\r\n%PDF-1.4"), "application/pdf")).toBe(true);
  });

  it("refuses files that aren't what they say", () => {
    expect(contentsMatch(bytes("<script>alert(1)</script>"), "image/png")).toBe(false);
    expect(contentsMatch(bytes("\x89PNG\r\n\x1a\n"), "image/jpeg")).toBe(false);
    expect(contentsMatch(bytes("RIFF1234WAVEfmt "), "image/webp")).toBe(false);
    expect(contentsMatch(bytes("hello"), "application/pdf")).toBe(false);
    expect(contentsMatch(new Uint8Array(), "image/png")).toBe(false);
    expect(contentsMatch(bytes("<svg/>"), "image/svg+xml")).toBe(false);
  });
});
