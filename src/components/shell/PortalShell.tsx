"use client";

import { type ReactNode, useMemo, useState } from "react";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { MobileNavDrawer } from "./MobileNavDrawer";
import { BottomNav } from "./BottomNav";
import { ClinicTimeZoneProvider } from "./ClinicTimeZone";
import { useCan } from "@/components/auth/Permissions";
import type { ShellConfig } from "./types";

export interface PortalShellProps extends ShellConfig {
  children: ReactNode;
}

/**
 * Shared, role-aware portal chrome (sidebar + top bar + mobile drawer) used
 * by every portal (Dentist, Hygienist, Receptionist, Patient). Each portal's
 * route group layout supplies its own `navItems`/`user`/`primaryAction` via
 * this `ShellConfig` — the shell itself has no role-specific logic.
 */
export function PortalShell({
  children,
  navItems,
  bottomNavItems,
  homeHref,
  user,
  showSearch,
  searchPlaceholder,
  primaryAction,
  patientsHref,
  profileHref,
  messagesHref,
  hasUnreadNotifications,
  notifications,
  timeZone,
}: PortalShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const can = useCan();

  /*
   * Nav is filtered to what this viewer may actually open.
   *
   * Pages are gated on permissions (`requirePagePermission`), so an item
   * whose permission has been revoked would otherwise render as a live link
   * that bounces the clicker straight back to their dashboard. An item with
   * no `permission` is always shown.
   *
   * The patient portal renders this same shell outside any
   * `PermissionsProvider`, where `can()` is false for everything — its nav
   * items carry no permission, so nothing is dropped.
   */
  const visibleNavItems = useMemo(
    () => navItems.filter((item) => !item.permission || can(item.permission)),
    [navItems, can],
  );
  const visibleBottomNavItems = useMemo(
    () => bottomNavItems?.filter((item) => !item.permission || can(item.permission)),
    [bottomNavItems, can],
  );
  const visiblePrimaryAction =
    primaryAction && (!primaryAction.permission || can(primaryAction.permission))
      ? primaryAction
      : undefined;

  const hasBottomNav = Boolean(visibleBottomNavItems && visibleBottomNavItems.length > 0);
  // Settings is in the avatar menu. Anything else the tab bar leaves out still needs the drawer.
  const needsDrawer = visibleNavItems.some(
    (item) =>
      item.href !== profileHref && !visibleBottomNavItems?.some((tab) => tab.href === item.href),
  );

  return (
    /*
     * App-shell layout: the shell itself is exactly one viewport tall and
     * clips, so the sidebar and top bar never move and only <main> scrolls.
     *
     * This is deliberate rather than `position: sticky` on each. The root
     * layout sets `overflow-x: hidden` on <html> and <body> (a horizontal-
     * scrollbar guard), and that makes <body> a scroll container which
     * itself never scrolls — so a sticky descendant resolves against a
     * scrollport that has no scroll and simply never sticks. Scrolling an
     * inner element sidesteps that entirely and keeps the guard intact.
     *
     * `h-dvh` (not `h-screen`) so mobile browser chrome collapsing doesn't
     * leave the bottom of the shell cut off.
     *
     * `relative` is load-bearing: `overflow-hidden` only clips descendants
     * whose containing block is inside it, and an `absolute` element (every
     * `sr-only` live region, every visually hidden checkbox) resolves against
     * the initial containing block instead when no ancestor is positioned.
     * Those escaped the shell and stretched the DOCUMENT — on the schedule a
     * hidden status line deep in the scrolled content made the page scroll
     * 108px, sliding the whole app up and leaving the bottom exposed.
     */
    <ClinicTimeZoneProvider timeZone={timeZone}>
      <div className="relative flex h-dvh overflow-hidden">
        {/* Stretches to the shell's full height as a flex item — no `sticky`
            or `self-start` needed now that the shell is viewport-sized, and
            the profile/log-out footer stays on screen at any scroll position. */}
        <div className="hidden lg:block">
          <Sidebar variant="desktop" navItems={visibleNavItems} homeHref={homeHref} user={user} />
        </div>

        <MobileNavDrawer
          open={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
          navItems={visibleNavItems}
          homeHref={homeHref}
          user={user}
        />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <TopBar
            onOpenMobileNav={() => setMobileNavOpen(true)}
            showMobileNavButton={needsDrawer}
            user={user}
            showSearch={showSearch}
            homeHref={homeHref}
            searchPlaceholder={searchPlaceholder}
            primaryAction={visiblePrimaryAction}
            patientsHref={patientsHref}
            profileHref={profileHref}
            messagesHref={messagesHref}
            hasUnreadNotifications={hasUnreadNotifications}
            notifications={notifications}
          />
          {/* The only scrolling region. `min-h-0` lets it actually shrink
              inside the flex column instead of forcing the shell taller. */}
          <main className="min-h-0 flex-1 overflow-y-auto bg-background">
            {/*
             * The scroll container fills the window so the background does too,
             * but the content itself stops at 1600px and centres. Without the
             * cap a 2560px monitor stretched this page to 2320px — cards over
             * 880px wide and text lines far past a comfortable measure. 1600 is
             * above every MacBook content width (a 16" gets 1488), so laptops
             * are unaffected and only genuinely large displays are reined in.
             */}
            <div className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 lg:p-8">{children}</div>
          </main>

          {/* A flex sibling of <main>, not an overlay — see BottomNav for why
              that keeps it clear of the scrolling content for free. */}
          {hasBottomNav && visibleBottomNavItems && <BottomNav items={visibleBottomNavItems} />}
        </div>
      </div>
    </ClinicTimeZoneProvider>
  );
}
