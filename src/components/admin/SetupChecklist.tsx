import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import type { SetupStep } from "@/lib/data/setup";
import { cn } from "@/lib/cn";

/** What is left to do before a new practice can start. Goes away once it's all done. */
export function SetupChecklist({ steps }: { steps: SetupStep[] }) {
  const left = steps.filter((step) => !step.isDone);
  if (left.length === 0) return null;
  return (
    <Card>
      <CardHeader className="flex-col items-start">
        <CardTitle>Finish setting up</CardTitle>
        <CardDescription>
          {steps.length - left.length} of {steps.length} done.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {steps.map((step) => (
            <li key={step.title} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span
                className={cn(
                  "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                  step.isDone ? "border-transparent bg-success-bg text-success-text" : "border-border-strong",
                )}
              >
                {step.isDone && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                <span className="sr-only">{step.isDone ? "Done:" : "To do:"}</span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-text-primary">{step.title}</p>
                {!step.isDone && <p className="text-xs text-text-secondary">{step.why}</p>}
              </div>
              {!step.isDone && step.href && (
                <Link
                  href={step.href}
                  className="touch-link shrink-0 gap-1 rounded-[var(--radius-sm)] text-sm font-medium text-[var(--color-brand-blue-text)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-blue)]"
                >
                  Open<span className="sr-only">: {step.title}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
