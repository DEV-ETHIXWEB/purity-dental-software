import type { ReactNode } from "react";
import { StaffPortal } from "@/components/shell/StaffPortal";
import { receptionistShellConfig } from "@/components/shell/nav-config";

export default function ReceptionistPortalLayout({ children }: { children: ReactNode }) {
  return (
    <StaffPortal
      role="RECEPTIONIST"
      basePath="/receptionist"
      config={receptionistShellConfig}
    >
      {children}
    </StaffPortal>
  );
}
