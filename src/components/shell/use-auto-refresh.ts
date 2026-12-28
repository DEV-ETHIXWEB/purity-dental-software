"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Fetches the page's data again every so often while someone is looking at it. */
export function useAutoRefresh(everyMs: number): void {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, everyMs);
    return () => window.clearInterval(timer);
  }, [router, everyMs]);
}
