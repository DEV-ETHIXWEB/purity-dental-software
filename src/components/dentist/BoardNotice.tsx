import { cn } from "@/lib/cn";

export interface Notice {
  text: string;
  tone: "success" | "error";
}

/** The line under a board that says what just happened. Always in the page, so screen readers announce it. */
export function BoardNotice({ notice }: { notice: Notice | null }) {
  return (
    <p
      aria-live="polite"
      className={cn(
        "mt-3 text-sm",
        !notice && "sr-only",
        notice?.tone === "error" ? "text-error-text" : "text-success-text",
      )}
    >
      {notice?.text}
    </p>
  );
}
