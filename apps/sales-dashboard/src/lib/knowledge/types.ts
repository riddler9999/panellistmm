export const categories = {
  hr: "HR Knowledge / General",
  sop: "Artifact Knowledge / SOP Diagram",
  organization: "Artifact Knowledge / Organization Chart",
  form: "Artifact Knowledge / HR Form",
} as const;

export const agents = {
  hr: "HR Consultant",
  sop: "SOP",
  organization: "Organization Chart",
  form: "HR Form",
} as const;

export type Target = keyof typeof categories;
export type EntryInput = { title: string; text: string; target: Target; language: "my" | "en" };
export type Entry = { id: string; title: string; text: string; category: string; language: string; answer?: string };
export type Search = { q: string; category?: string; offset: number };
export const pageSize = 15;
export const textLimit = 6000;

export function targetKey(value: unknown): Target | undefined {
  return typeof value === "string" && Object.hasOwn(categories, value) ? value as Target : undefined;
}
