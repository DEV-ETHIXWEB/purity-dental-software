import { describe, expect, it } from "vitest";
import {
  overridesForAssignedRole,
  refuseAccountChange,
  refusePermissionChange,
  refuseRoleAssignment,
} from "./staff-guard";

const admin = { id: "admin", role: "ADMIN" as const };
const otherAdmin = { id: "admin-2", role: "ADMIN" as const };
const dentist = { id: "dentist", role: "DENTIST" as const };
/** The account from the takeover: front desk, plus delegated staff control. */
const manager = {
  id: "manager",
  role: "RECEPTIONIST" as const,
  permissionOverrides: { "staff.manage": true, "permissions.manage": true },
};

describe("refuseAccountChange", () => {
  it("keeps admin accounts out of reach of delegated staff managers", () => {
    expect(refuseAccountChange(manager, admin)).toMatch(/only an admin/i);
  });

  it("still lets them manage everyone else, and admins manage admins", () => {
    expect(refuseAccountChange(manager, dentist)).toBeNull();
    expect(refuseAccountChange(admin, otherAdmin)).toBeNull();
  });
});

describe("refuseRoleAssignment", () => {
  it("stops a delegated staff manager making themself admin", () => {
    expect(refuseRoleAssignment(manager, "ADMIN", manager)).toMatch(/only an admin/i);
  });

  it("stops them creating or promoting anyone else to admin", () => {
    expect(refuseRoleAssignment(manager, "ADMIN")).toMatch(/only an admin/i);
    expect(refuseRoleAssignment(manager, "ADMIN", dentist)).toMatch(/only an admin/i);
  });

  it("stops them changing their own role at all, or demoting an admin", () => {
    expect(refuseRoleAssignment(manager, "DENTIST", manager)).toMatch(/your own role/i);
    expect(refuseRoleAssignment(manager, "DENTIST", admin)).toMatch(/only an admin/i);
  });

  it("allows ordinary role changes", () => {
    expect(refuseRoleAssignment(manager, "HYGIENIST", dentist)).toBeNull();
    expect(refuseRoleAssignment(manager, "RECEPTIONIST")).toBeNull();
    expect(refuseRoleAssignment(admin, "ADMIN", dentist)).toBeNull();
  });
});

describe("refusePermissionChange", () => {
  it("stops anyone but an admin changing their own permissions", () => {
    expect(refusePermissionChange(manager, manager, "audit.view", true)).toMatch(/your own/i);
    expect(refusePermissionChange(admin, admin, "audit.view", false)).toBeNull();
  });

  it("stops them handing out a permission they don't hold", () => {
    expect(refusePermissionChange(manager, dentist, "audit.view", true)).toMatch(/hold yourself/i);
    expect(refusePermissionChange(manager, dentist, "messaging.grant", true)).toBeNull();
  });

  it("treats clearing a denial as the grant it is", () => {
    // A dentist prescribes by default, so "back to default" switches it on.
    expect(refusePermissionChange(manager, dentist, "prescriptions.manage", null)).toMatch(
      /hold yourself/i,
    );
    expect(refusePermissionChange(manager, dentist, "audit.view", null)).toBeNull();
  });

  it("always allows taking a permission away", () => {
    expect(refusePermissionChange(manager, dentist, "prescriptions.manage", false)).toBeNull();
  });
});

describe("overridesForAssignedRole", () => {
  it("starts a dentist added by the front desk with prescribing off", () => {
    const receptionist = { id: "r", role: "RECEPTIONIST" as const };
    expect(overridesForAssignedRole(receptionist, "DENTIST")).toEqual({
      "prescriptions.manage": false,
    });
    expect(overridesForAssignedRole(receptionist, "HYGIENIST")).toEqual({});
  });

  it("leaves a dentist added by an admin on the role defaults", () => {
    expect(overridesForAssignedRole(admin, "DENTIST")).toEqual({});
  });

  it("keeps the exceptions someone already has", () => {
    expect(overridesForAssignedRole(manager, "DENTIST", { "audit.view": true })).toEqual({
      "audit.view": true,
      "prescriptions.manage": false,
    });
    expect(
      overridesForAssignedRole(manager, "DENTIST", { "prescriptions.manage": true }),
    ).toEqual({ "prescriptions.manage": true });
  });
});
