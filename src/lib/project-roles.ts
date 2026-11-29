// Client-safe: no server imports, so client components can use the role list.
export const PROJECT_ROLES = [
  "Owner",
  "Admin",
  "Developer",
  "Moderator",
  "Member",
] as const;

export type ProjectRole = (typeof PROJECT_ROLES)[number];
