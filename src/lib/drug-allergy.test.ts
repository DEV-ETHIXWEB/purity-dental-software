import { describe, expect, it } from "vitest";
import { allergyConflicts } from "./drug-allergy";

describe("allergyConflicts", () => {
  it.each([
    // The case from the QA report, and the one the words alone don't reveal.
    ["Penicillin VK", "Penicillin allergy"],
    ["Amoxicillin", "Penicillin allergy"],
    ["amoxicilin 500", "PCN"],
    ["Augmentin", "Allergic to penicillin"],
    ["Cephalexin", "Penicillin allergy"],
    ["Azithromycin", "Erythromycin allergy"],
    ["Bactrim DS", "Sulfa allergy"],
    ["Ibuprofen 600mg", "Aspirin allergy"],
    ["Naproxen", "NSAIDs"],
    ["Hydrocodone", "Codeine intolerance"],
    ["Tylenol #3", "Codeine allergy"],
    ["Articaine", "Lidocaine allergy"],
    ["Lidocaine with epinephrine", "Sulfite sensitivity"],
    ["Metronidazole", "Flagyl - rash"],
    ["Peridex rinse", "Chlorhexidine allergy"],
    // Not in any family, but named outright.
    ["Nystatin suspension", "Nystatin allergy"],
  ])("warns about %s for a patient with %s", (medication, alert) => {
    expect(allergyConflicts(medication, [alert])).toEqual([alert]);
  });

  it.each([
    ["Clindamycin", "Penicillin allergy"],
    ["Ibuprofen", "Penicillin allergy"],
    ["Amoxicillin", "Latex allergy"],
    ["Amoxicillin", "Diabetic"],
    ["Sensitive toothpaste", "Sensitive gums"],
    ["Morphine sulfate", "Sulfa allergy"],
    ["Fluconazole", "Metronidazole allergy"],
    ["Amoxicillin", "No known allergies"],
  ])("stays quiet about %s for a patient with %s", (medication, alert) => {
    expect(allergyConflicts(medication, [alert])).toEqual([]);
  });

  it("returns only the alerts involved, as written", () => {
    expect(
      allergyConflicts("Amoxicillin", ["Latex allergy", "PENICILLIN (anaphylaxis)", "Sensitive gums"]),
    ).toEqual(["PENICILLIN (anaphylaxis)"]);
    expect(allergyConflicts("Amoxicillin", [])).toEqual([]);
  });
});
