import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashToken } from "./tokens";

/** The counting itself is one Postgres statement; here the database only answers with a count. */
const queryRaw = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: queryRaw } }));

import { clientAddress, hitRateLimit } from "./rate-limit";

const RULE = { max: 3, windowMs: 60_000 };

describe("hitRateLimit", () => {
  beforeEach(() => queryRaw.mockReset());

  it("allows attempts up to the limit and refuses the next one", async () => {
    queryRaw.mockResolvedValueOnce([{ count: 3 }]).mockResolvedValueOnce([{ count: 4 }]);
    expect(await hitRateLimit("login:someone@example.com", RULE)).toBe(true);
    expect(await hitRateLimit("login:someone@example.com", RULE)).toBe(false);
  });

  it("only stores a hash of the key", async () => {
    queryRaw.mockResolvedValue([{ count: 1 }]);
    await hitRateLimit("login:someone@example.com", RULE);
    const values = queryRaw.mock.calls[0].slice(1);
    expect(values).toContain(hashToken("login:someone@example.com"));
    expect(JSON.stringify(values)).not.toContain("someone@example.com");
  });
});

describe("clientAddress", () => {
  it("uses the address the last proxy saw, not what the visitor claimed", () => {
    const headers = new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2, 203.0.113.9" });
    expect(clientAddress(headers)).toBe("203.0.113.9");
  });

  it("copes with no proxy at all", () => {
    expect(clientAddress(new Headers())).toBe("unknown");
  });
});
