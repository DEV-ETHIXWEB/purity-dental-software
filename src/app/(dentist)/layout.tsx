import type { ReactNode } from "react";
import { StaffPortal } from "@/components/shell/StaffPortal";
import { dentistShellConfig } from "@/components/shell/nav-config";

export default function DentistPortalLayout({ children }: { children: ReactNode }) {
  return (
    <StaffPortal
      role="DENTIST"
      basePath=""
      config={dentistShellConfig}
    >
      {children}
    </StaffPortal>
  );
}
