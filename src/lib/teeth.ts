/** Where treatment goes: 1 of the 32 adult teeth (universal numbering), or an area of the mouth. */

export const TOOTH_NUMBERS = Array.from({ length: 32 }, (_, i) => i + 1);
export const MOUTH_AREAS = ["Full mouth", "Upper Right", "Upper Left", "Lower Left", "Lower Right"] as const;

/** 14 from "#14" or "14". Null for an area such as "Full mouth". */
export function toothNumber(tooth: string): number | null {
  const match = /^#?(\d{1,2})$/.exec(tooth.trim());
  const number = match ? Number(match[1]) : 0;
  return number >= 1 && number <= 32 ? number : null;
}

export function quadrantOf(tooth: number): string {
  if (tooth <= 8) return "Upper Right";
  if (tooth <= 16) return "Upper Left";
  if (tooth <= 24) return "Lower Left";
  return "Lower Right";
}

/** "Tooth #14 · Upper Left", or just the area. */
export function describeTooth({ tooth, quadrant }: { tooth: string; quadrant: string }): string {
  const place = toothNumber(tooth) === null ? tooth : `Tooth ${tooth}`;
  return [place, quadrant].filter(Boolean).join(" · ");
}
