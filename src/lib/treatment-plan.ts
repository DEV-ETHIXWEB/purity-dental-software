import type { TreatmentPlanItem } from "@/generated/prisma/client";

const ORDER = { COMPLETED: 1, ACTIVE: 2, PLANNED: 3, DECLINED: 4 } as const;

/** A patient's plan in the order it happens, with the numbers both patient pages show. */
export function summarisePlan(plan: TreatmentPlanItem[]) {
  const steps = plan
    .filter((item) => item.status !== "DECLINED")
    .sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const done = steps.filter((item) => item.status === "COMPLETED").length;
  const active = steps.find((item) => item.status === "ACTIVE") ?? null;
  return {
    steps,
    active,
    done,
    /** Steps still to finish. */
    open: steps.length - done,
    title: [...new Set(steps.filter((s) => s.status !== "COMPLETED").map((s) => s.procedure))].join(" + "),
    percentDone: steps.length > 0 ? Math.round((done / steps.length) * 100) : 0,
  };
}
