/** Project names, colours and icons shared by the server actions and the UI. */

export type ProjectSummary = { id: string; slug: string; name: string; color: string; icon: string };

export const PROJECT_COLORS = [
  { value: "#7F87E6", label: "Periwinkle" },
  { value: "#4A97E8", label: "Blue" },
  { value: "#2BA89C", label: "Teal" },
  { value: "#4FAE63", label: "Green" },
  { value: "#D99A2B", label: "Amber" },
  { value: "#E57A45", label: "Orange" },
  { value: "#E0627D", label: "Rose" },
  { value: "#A874E0", label: "Violet" },
] as const;

export const PROJECT_ICONS = ["folder", "globe", "car", "coins", "shield", "map", "wrench", "bug", "rocket", "users", "palette", "server"] as const;
export type ProjectIconName = (typeof PROJECT_ICONS)[number];

/** Value of the project filter for issues that are in no project. */
export const NO_PROJECT = "NONE";

export const projectSummarySelect = { id: true, slug: true, name: true, color: true, icon: true } as const;

export function slugifyProjectName(name: string): string {
  const slug = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");
  return slug || "project";
}

export function parseProjectInput(input: { name: unknown; description: unknown; color: unknown; icon: unknown }):
  | { error: string }
  | { data: { name: string; description: string | null; color: string; icon: string } } {
  const { name, description, color, icon } = input;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 60) return { error: "Enter a project name of 1 to 60 characters." };
  if (typeof description !== "string" || description.length > 500) return { error: "Description must be 500 characters or fewer." };
  if (!PROJECT_COLORS.some((option) => option.value === color)) return { error: "Choose one of the listed colors." };
  if (!(PROJECT_ICONS as readonly unknown[]).includes(icon)) return { error: "Choose one of the listed icons." };
  return { data: { name: name.trim(), description: description.trim() || null, color: color as string, icon: icon as string } };
}
