import { z } from "@/lib/validation/zod";
import { entriesError, parseEntries } from "@/lib/medical-history";
import { isEmail, isPhone } from "@/lib/validation/contact";

/** A one-per-line text box, parsed into a list. */
const medicalList = z
  .string()
  .optional()
  .transform((text) => parseEntries(text ?? ""))
  .superRefine((entries, ctx) => {
    const message = entriesError(entries);
    if (message) ctx.addIssue({ code: "custom", message });
  });

/**
 * Validation schema for the Receptionist portal's patient registration form.
 * Field shapes mirror the `Patient` Prisma model (first/last name, DOB, sex,
 * phone, email, insurance provider/plan) so a valid submission maps directly
 * onto `prisma.patient.create()`'s input.
 */
export const patientRegistrationSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, "First name is required.")
    .max(60, "First name is too long."),
  lastName: z
    .string()
    .trim()
    .min(1, "Last name is required.")
    .max(60, "Last name is too long."),
  dateOfBirth: z
    .string()
    .min(1, "Date of birth is required.")
    .refine((val) => /^\d{4}-\d{2}-\d{2}$/.test(val) && !Number.isNaN(new Date(val).getTime()), {
      message: "Enter a valid date.",
    })
    .refine(
      (val) => {
        const date = new Date(val);
        return date.getTime() <= Date.now();
      },
      { message: "Date of birth can't be in the future." },
    )
    .refine(
      (val) => {
        const date = new Date(val);
        const minDate = new Date();
        minDate.setFullYear(minDate.getFullYear() - 130);
        return date.getTime() >= minDate.getTime();
      },
      { message: "Enter a realistic date of birth." },
    ),
  sex: z.enum(["MALE", "FEMALE", "OTHER"], {
    error: "Select a sex on file.",
  }),
  phone: z
    .string()
    .trim()
    .min(1, "Phone number is required.")
    .refine(isPhone, "Enter a valid phone number."),
  // Not everyone has one. It's asked for again if they want to use the portal.
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine((val) => val === "" || isEmail(val), "Enter a valid email address.")
    .transform((val) => val || null),
  /*
   * Optional, both of them. These were required, which made a self-pay
   * patient impossible to register at all — and the schema has always had
   * both columns nullable, so the form was stricter than the data model it
   * writes to. Empty still normalises to undefined so a blank field stores
   * NULL rather than "".
   */
  insuranceProvider: z
    .string()
    .trim()
    .max(80, "Insurance provider name is too long.")
    .optional()
    .transform((v) => (v ? v : undefined)),
  insurancePlan: z
    .string()
    .trim()
    .max(80, "Insurance plan name is too long.")
    .optional()
    .transform((v) => (v ? v : undefined)),
  /*
   * Optional so a booking taken over the phone isn't blocked on them, but
   * leaving allergies blank is not the same as having none: unless one is
   * listed or "No known allergies" is ticked, the record shows them as not
   * recorded until someone asks.
   */
  medicalAlerts: medicalList,
  conditions: medicalList,
  medications: medicalList,
  noKnownAllergies: z.boolean().optional().default(false),
});

export type PatientRegistrationInput = z.infer<typeof patientRegistrationSchema>;

/** What the form holds while it's being filled in: every field present, text still text. */
export type PatientRegistrationFormValues = Omit<
  Required<z.input<typeof patientRegistrationSchema>>,
  "sex"
> & {
  /** Blank until someone picks, so nobody is recorded with a sex the form chose for them. */
  sex: PatientRegistrationInput["sex"] | "";
};

/** The parts of the record that say who someone is, checked the same way when they're corrected. */
export const patientIdentitySchema = patientRegistrationSchema.pick({
  firstName: true,
  lastName: true,
  dateOfBirth: true,
  sex: true,
});

/** Flattened field-level error messages, keyed by field name. */
export type PatientRegistrationErrors = Partial<
  Record<keyof PatientRegistrationInput, string>
>;
