/**
 * Spots a prescription that looks unsafe given the allergies on file.
 *
 * A safety net, not a drug database: it knows the medicines a dental practice
 * commonly prescribes, by family, because the dangerous mismatch is the one
 * that isn't obvious from the words ("Penicillin allergy" against
 * "Amoxicillin"). No match means "nothing recognised", never "safe", so the
 * UI must always show the alerts themselves and must not say a drug was
 * cleared. It leans towards warning too often: a warning costs one click.
 */

const PENICILLINS = /cil+in|\bpcn\b|\bpen[ -]?vk?\b|\bamox|augmentin|clavul/i;
const CEPHALOSPORINS = /\bcef|\bceph|keflex|duricef|omnicef|rocephin/i;

/** Each entry is one family: an alert and a medicine that both match it conflict. */
const DRUG_FAMILIES: readonly RegExp[] = [
  // Together because a reaction to one can carry over to the other.
  new RegExp(`${PENICILLINS.source}|${CEPHALOSPORINS.source}|beta.?lactam`, "i"),
  /thromycin|zithromax|z-?pa[ck]k?\b|biaxin|macrolide/i,
  /clindamycin|lincomycin|cleocin/i,
  /cycline|vibramycin|arestin|periostat/i,
  // `(?!te)` keeps "morphine sulfate" out: sulfates aren't sulfa drugs.
  /sul(f|ph)a(?!te)|bactrim|septra|trimethoprim|co-?trimoxazole/i,
  /nidazole|flagyl/i,
  /conazole|diflucan|clotrimazole/i,
  /floxacin|\bcipro|levaquin|quinolone/i,
  /ibuprofen|advil|motrin|naproxen|naprosyn|aleve|aspirin|\basa\b|excedrin|percodan|ketorolac|toradol|diclofenac|voltaren|celecoxib|celebrex|meloxicam|mobic|etodolac|ketoprofen|indomet|\bnsaids?\b|anti-?inflammator/i,
  /acetaminophen|paracetamol|tylenol|percocet|vicodin|norco|excedrin/i,
  /codeine|codone|morphine|tramadol|ultram|vicodin|norco|perco(cet|dan)|tylenol ?#? ?[34]\b|opioid|opiate/i,
  /caine\b|novocain|local an(a)?esthetic/i,
  // Local anaesthetics with a vasoconstrictor are preserved with sulfites.
  /sul(f|ph)ite|epinephrine|\bepi\b|levonordefrin/i,
  /chlor(o)?hexidine|peridex|periogard/i,
  /iodine|betadine/i,
  /azepam|zolam|valium|halcion|ativan|xanax|benzodiazepine/i,
  /predniso|dexameth|medrol|cortisone|triamcinolone|corticosteroid/i,
];

/** Words in an alert that describe the reaction rather than the drug. */
const NOT_A_DRUG = new Set([
  "allergy", "allergies", "allergic", "sensitive", "sensitivity", "reaction", "severe", "mild",
  "intolerance", "intolerant", "avoid", "known", "drug", "drugs", "with", "rash", "anaphylaxis",
  "gums", "teeth", "tooth", "oral", "mouth", "tablet", "tablets", "gel", "rinse", "paste",
]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 3 && !NOT_A_DRUG.has(w));
}

/** The entries in `alerts` that `medication` looks unsafe for, unchanged and in order. */
export function allergyConflicts(medication: string, alerts: readonly string[]): string[] {
  const medicationWords = new Set(words(medication));
  return alerts.filter(
    (alert) =>
      DRUG_FAMILIES.some((family) => family.test(alert) && family.test(medication)) ||
      // Anything outside the list above, when it is named outright.
      words(alert).some((w) => medicationWords.has(w)),
  );
}
