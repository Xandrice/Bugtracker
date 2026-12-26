import { db } from "@/lib/db";
import { memberRole } from "@/lib/api/tokens";
import type { ProjectRole } from "@/lib/project-roles";

export async function getOwnerMemberIds(): Promise<string[]> {
  const members = await db.projectMember.findMany({
    select: { id: true, role: true, staffRole: { select: { baseRole: true } } },
  });
  return members.filter((member) => memberRole(member) === "Owner").map((member) => member.id);
}

/**
 * Owner is the only role that can delete all project data, so only an Owner may
 * give it or take it away, and the last Owner has to appoint another first.
 * New projects start with an Admin and no Owner, so until one exists an Admin
 * may appoint the first.
 *
 * `before` and `after` are effective roles; `memberIds` are the members changing.
 */
export async function ownerChangeError(
  actorRole: ProjectRole | null,
  before: ProjectRole | null,
  after: ProjectRole | null,
  memberIds: string[] = []
): Promise<string | null> {
  if (before !== "Owner" && after !== "Owner") return null;

  const owners = await getOwnerMemberIds();
  if (owners.length === 0) return null;
  if (actorRole !== "Owner") {
    return "You do not have permission to give or take away the Owner role. Only an Owner can.";
  }
  if (after !== "Owner" && owners.every((id) => memberIds.includes(id))) {
    return "This is the last Owner. Appoint another Owner first.";
  }
  return null;
}
