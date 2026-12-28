/**
 * What each recorded action is called on the Activity page.
 *
 * The keys are written by the actions themselves and never change, so old rows
 * keep reading correctly. `audit-format.test.ts` checks that every key the code
 * writes has a name here.
 */
const ACTION_LABELS: Record<string, string> = {
  "account.profile_updated": "Updated their profile",
  "appointment.booked": "Booked a visit",
  "appointment.booked_by_patient": "Booked a visit online",
  "appointment.booked_from_waitlist": "Booked a visit from the waitlist",
  "appointment.cancelled": "Cancelled a visit",
  "appointment.cancelled_by_patient": "Cancelled a visit online",
  "appointment.marked_completed": "Marked a visit completed",
  "appointment.marked_no_show": "Marked a visit as a no show",
  "appointment.moved": "Moved a visit",
  "appointment.rescheduled_by_patient": "Moved a visit online",
  "appointment.status_changed": "Changed a visit's status",
  "auth.account_activated": "Set up their account",
  "auth.login": "Signed in",
  "auth.login_failed": "Failed to sign in",
  "auth.logout": "Signed out",
  "auth.password_changed": "Changed their password",
  "auth.password_reset_requested": "Password reset link sent",
  "consentForm.issue": "Issued a consent form",
  "consentForm.sign": "Signed a consent form",
  "document.delete": "Removed a document",
  "document.upload": "Uploaded a document",
  "document.viewed": "Opened a document",
  "fee.created": "Added a service to the price list",
  "fee.removed": "Removed a service from the price list",
  "fee.restored": "Put a service back on the price list",
  "fee.updated": "Changed a service on the price list",
  "invoice.created_from_treatment": "Billed a treatment",
  "invoice.created_manual": "Created an invoice",
  "invoice.marked_paid": "Marked an invoice paid",
  "invoice.paid_online": "Invoice paid online",
  "invoice.paid_twice": "Invoice paid online after it was settled",
  "invoice.payment_started": "Opened the online payment page",
  "invoice.payment_undone": "Undid a payment",
  "invoice.reminded": "Sent a payment reminder",
  "invoice.voided": "Voided an invoice",
  "patient.access_off": "Turned off a patient's login",
  "patient.access_on": "Turned on a patient's login",
  "patient.access_sent": "Sent a patient their login link",
  "patient.billing_updated": "Updated a patient's insurance",
  "patient.contact_updated": "Updated a patient's contact details",
  "patient.demographics_updated": "Updated a patient's personal details",
  "patient.medical_history_updated": "Updated allergies and medical history",
  "patient.messaging_granted": "Let a patient send messages",
  "patient.messaging_revoked": "Stopped a patient sending messages",
  "patient.recall_reminded": "Sent a recall reminder",
  "patient.registered": "Registered a patient",
  "patient.status_changed": "Changed a patient's status",
  "patient.viewed": "Opened a patient's record",
  "practice.updated": "Updated practice settings",
  "prescription.create": "Wrote a prescription",
  "prescription.create_despite_allergy": "Prescribed despite an allergy warning",
  "prescription.status": "Changed a prescription's status",
  "provider.create": "Added a clinician",
  "provider.disable": "Turned off a clinician's account",
  "provider.enable": "Turned on a clinician's account",
  "provider.invited": "Sent a clinician their login link",
  "provider.update": "Updated a clinician",
  "staff.created": "Added a staff member",
  "staff.deactivated": "Turned off a staff account",
  "staff.password_link_sent": "Sent a staff member a password link",
  "staff.permission_changed": "Changed a staff member's permissions",
  "staff.reactivated": "Turned on a staff account",
  "staff.role_changed": "Changed a staff member's role",
  "staff.updated": "Updated a staff member",
  "treatment.note_added": "Added a clinical note",
  "treatment.perio_charted": "Recorded gum measurements",
  "treatment.plan_added": "Added to a treatment plan",
  "treatment.plan_removed": "Removed from a treatment plan",
  "treatment.plan_updated": "Changed a treatment plan",
  "user.photo_updated": "Changed their photo",
};

export function hasAuditLabel(action: string): boolean {
  return action in ACTION_LABELS;
}

export function describeAuditAction(action: string): string {
  const known = ACTION_LABELS[action];
  if (known) return known;
  // "some_area.did_a_thing" becomes "Did a thing".
  const words = action.slice(action.indexOf(".") + 1).replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : action;
}

/** The actions whose name on the page contains `text`. */
export function auditActionsNamed(text: string): string[] {
  const wanted = text.trim().toLowerCase();
  if (!wanted) return [];
  return Object.keys(ACTION_LABELS).filter((action) => ACTION_LABELS[action].toLowerCase().includes(wanted));
}
