import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { auditActionsNamed, describeAuditAction, hasAuditLabel } from "./audit-format";

/** Every "area.did_a_thing" key in the files that write to the log. */
function writtenActions(): string[] {
  const root = join(process.cwd(), "src");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
    (file) => /\.tsx?$/.test(file) && !file.includes("generated") && !file.includes(".test."),
  );
  const found = new Set<string>();
  for (const file of files) {
    const source = readFileSync(join(root, file), "utf8");
    if (!/writeAuditLog|recordView/.test(source)) continue;
    const statements = source.match(/(?:\baction|_ACTION\b)\s*[:=][^;]*?(?:,\n|;)/g) ?? [];
    for (const statement of statements) {
      for (const [, key] of statement.matchAll(/"([a-zA-Z]+\.[a-z_]+)"/g)) found.add(key);
    }
  }
  return [...found];
}

describe("activity log names", () => {
  it("has a name for every action the code records", () => {
    const actions = writtenActions();
    expect(actions.length).toBeGreaterThan(55);
    expect(actions.filter((action) => !hasAuditLabel(action))).toEqual([]);
  });

  it("still reads sensibly for a key it doesn't know", () => {
    expect(describeAuditAction("sensor.unit_calibrated")).toBe("Unit calibrated");
    expect(describeAuditAction("plain")).toBe("Plain");
  });

  it("finds actions by the words on the page", () => {
    expect(auditActionsNamed("no show")).toEqual(["appointment.marked_no_show"]);
    expect(auditActionsNamed("  ")).toEqual([]);
  });
});
