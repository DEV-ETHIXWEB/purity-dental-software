import type { ReactNode } from "react";
import { StaffPortal } from "@/components/shell/StaffPortal";
import { hygienistShellConfig } from "@/components/shell/nav-config";

export default function HygienistPortalLayout({ children }: { children: ReactNode }) {
  return (
    <StaffPortal
      role="HYGIENIST"
      basePath="/hygienist"
      config={hygienistShellConfig}
    >
      {children}
    </StaffPortal>
  );
}
