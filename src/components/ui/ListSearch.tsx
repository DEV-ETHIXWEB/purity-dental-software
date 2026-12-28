"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/Input";

export interface ListSearchProps {
  label: string;
  placeholder: string;
  /** The search in the address now, `?q=`. */
  query: string;
  /** Read out when it changes, e.g. "3 patients found". */
  resultText: string;
}

const TYPING_PAUSE_MS = 250;

/** A search box for a list the server filters. The search lives in the address, so it survives a refresh. */
export function ListSearch({ label, placeholder, query, resultText }: ListSearchProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const timer = useRef<number | undefined>(undefined);
  const [value, setValue] = useState(query);
  const [shown, setShown] = useState(query);
  const [sent, setSent] = useState(query);

  // A search from the top bar replaces what's typed. Our own results coming back must not.
  if (query !== shown) {
    setShown(query);
    if (query !== sent) {
      setValue(query);
      setSent(query);
    }
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function handleChange(next: string) {
    setValue(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const search = new URLSearchParams(params);
      const trimmed = next.trim();
      if (trimmed) search.set("q", trimmed);
      else search.delete("q");
      // The old page number means nothing in a new set of results.
      search.delete("page");
      setSent(trimmed);
      router.replace(`${pathname}?${search}`, { scroll: false });
    }, TYPING_PAUSE_MS);
  }

  return (
    <div className="relative w-full max-w-sm">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
        aria-hidden="true"
      />
      <Input
        label={label}
        wrapperClassName="gap-0 [&>label]:sr-only"
        className="pl-9"
        placeholder={placeholder}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
      />
      <span className="sr-only" aria-live="polite">
        {resultText}
      </span>
    </div>
  );
}
