"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { idleState } from "@/lib/idle";

/** Shared by every tab, so working in one keeps the others signed in. */
const LAST_ACTIVE_KEY = "purity:last-active";
const CHECK_EVERY_MS = 1_000;
/** The server only needs to hear about activity this often. */
const PING_EVERY_MS = 60_000;

function readShared(): number {
  try {
    return Number(window.localStorage.getItem(LAST_ACTIVE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeShared(at: number): void {
  try {
    window.localStorage.setItem(LAST_ACTIVE_KEY, String(at));
  } catch {
    // Storage switched off: this tab still keeps its own time.
  }
}

/**
 * Signs people out after a stretch without activity, so a screen left open at
 * the front desk doesn't stay open to whoever walks up. The server enforces
 * the same limit; this is what clears the records off the screen.
 */
export function IdleGuard({ idleMinutes }: { idleMinutes: number | null }) {
  const pathname = usePathname();
  const lastActive = useRef(0);
  const [asking, setAsking] = useState(false);
  const askingRef = useRef(false);
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (idleMinutes === null) return;
    const minutes = idleMinutes;
    let lastPing = Date.now();
    let leaving = false;
    lastActive.current = Date.now();
    writeShared(lastActive.current);

    async function leave(tellServer: boolean) {
      if (leaving) return;
      leaving = true;
      if (tellServer) await fetch("/api/session", { method: "DELETE" }).catch(() => {});
      // A full page load, so nothing of the last patient stays in memory.
      window.location.replace(`/login?ended=idle&from=${encodeURIComponent(pathnameRef.current)}`);
    }

    function onActivity() {
      // Once the question is up, only its button counts.
      if (askingRef.current) return;
      const now = Date.now();
      if (now - lastActive.current > 1_000) writeShared(now);
      lastActive.current = now;
    }

    function check() {
      const now = Date.now();
      const seen = Math.max(lastActive.current, readShared());
      const state = idleState(now - seen, minutes);
      if (state === "ended") return void leave(true);
      if (askingRef.current !== (state === "warning")) {
        askingRef.current = state === "warning";
        setAsking(askingRef.current);
      }
      if (seen > lastPing && now - lastPing >= PING_EVERY_MS) {
        lastPing = now;
        fetch("/api/session", { method: "POST" })
          .then((response) => (response.status === 401 ? leave(false) : undefined))
          .catch(() => {});
      }
    }

    const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
    for (const event of events) window.addEventListener(event, onActivity, { passive: true, capture: true });
    // Timers sleep with the computer, so look again the moment it wakes.
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    return () => {
      for (const event of events) window.removeEventListener(event, onActivity, { capture: true });
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.clearInterval(timer);
    };
  }, [idleMinutes]);

  function stay() {
    lastActive.current = Date.now();
    writeShared(lastActive.current);
    askingRef.current = false;
    setAsking(false);
  }

  return (
    <Modal
      open={asking}
      onClose={stay}
      title="Still there?"
      description="You'll be signed out in under a minute to keep patient records private."
      footer={<Button onClick={stay}>Stay signed in</Button>}
      className="max-w-sm"
    >
      <p className="text-sm text-text-secondary">Anything you haven&apos;t saved will be lost.</p>
    </Modal>
  );
}
