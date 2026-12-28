import "server-only";
import { revalidatePath } from "next/cache";

/** Every screen that lists or counts appointments. */
export function revalidateSchedules(): void {
  for (const path of [
    "/schedule",
    "/dashboard",
    "/hygienist/schedule",
    "/hygienist/dashboard",
    "/receptionist/schedule",
    "/receptionist/dashboard",
    "/patient/appointments",
    "/patient/dashboard",
  ]) {
    revalidatePath(path);
  }
}

/** Every screen that shows an invoice or a balance. */
export function revalidateBilling(): void {
  for (const portal of ["", "/hygienist", "/receptionist"]) {
    revalidatePath(`${portal}/billing`, "layout");
    revalidatePath(`${portal}/dashboard`);
  }
  revalidatePath("/patient/billing");
  revalidatePath("/patient/dashboard");
}

/** One patient's record, in every portal that shows it. */
export function revalidatePatient(patientId: string): void {
  for (const portal of ["", "/hygienist", "/receptionist"]) {
    revalidatePath(`${portal}/patients/${patientId}`);
    revalidatePath(`${portal}/patients`);
  }
  revalidatePath("/patient/care");
}
