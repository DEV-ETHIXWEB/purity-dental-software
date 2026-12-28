import type { ReactNode } from "react";
import { StaffPortal } from "@/components/shell/StaffPortal";
import { adminShellConfig } from "@/components/shell/nav-config";

export default function AdminPortalLayout({ children }: { children: ReactNode }) {
  return (
    <StaffPortal
      role="ADMIN"
      // Admin has no billing or messages of its own, so its alerts open at the front desk.
      basePath="/receptionist"
      config={adminShellConfig}
    >
      {children}
    </StaffPortal>
  );
}
