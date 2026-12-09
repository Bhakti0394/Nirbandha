import { z } from "zod";

export const WORK_SUPPORT_LABELS = {
  voice_dictation: "Voice dictation",
  switch_input: "Switch input",
  eye_gaze_input: "Eye-gaze input",
  assistive_technology_permission: "Permission to use assistive technology",
  remote_hybrid_arrangement: "Remote or hybrid work",
  manual_task_assistance: "Help with frequent manual tasks",
} as const;

export type WorkSupportKey = keyof typeof WORK_SUPPORT_LABELS;
export const WORK_SUPPORT_KEYS = Object.keys(WORK_SUPPORT_LABELS) as WorkSupportKey[];
export const WORK_SUPPORT_STATUSES = {
  available: "Employer says available",
  discuss: "Can discuss",
} as const;
export type WorkSupportStatus = keyof typeof WORK_SUPPORT_STATUSES;

export const workDetailsSchema = z.object({
  duties: z.string().trim().max(1500).default(""),
  support: z.partialRecord(z.enum(WORK_SUPPORT_KEYS), z.enum(["available", "discuss"])).default({}),
});

export type WorkDetails = z.output<typeof workDetailsSchema>;

export function workSupportRank(details: WorkDetails | undefined, preferences: WorkSupportKey[]) {
  return preferences.reduce((score, key) => {
    const status = details?.support[key];
    return score + (status === "available" ? 2 : status === "discuss" ? 1 : 0);
  }, 0);
}

export function workSupportExcerptRank(excerpt: string | undefined, preferences: WorkSupportKey[]) {
  const text = ` ${(excerpt ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
  return preferences.filter((key) =>
    text.includes(` ${WORK_SUPPORT_LABELS[key].toLowerCase().replace(/[^a-z0-9]+/g, " ")} `),
  ).length;
}
