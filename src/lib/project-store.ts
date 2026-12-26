import { db } from "./db";
import { projectSummarySelect, type ProjectSummary } from "./projects";

/** Projects a new or existing issue can be put in. */
export function getActiveProjects(): Promise<ProjectSummary[]> {
  return db.project.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" }, select: projectSummarySelect });
}

/** Unfinished and finished issues per project id; the key `null` holds issues in no project. */
export async function getProjectCounts() {
  const rows = await db.issue.groupBy({ by: ["projectId", "status"], _count: { _all: true } });
  const counts = new Map<string | null, { open: number; done: number }>();
  for (const row of rows) {
    const entry = counts.get(row.projectId) ?? { open: 0, done: 0 };
    entry[row.status === "DONE" ? "done" : "open"] += row._count._all;
    counts.set(row.projectId, entry);
  }
  return counts;
}

/** What the sidebar shows. Projects are for signed-in staff only. */
export async function getSidebarData(userId: string | undefined) {
  if (!userId) return { projects: [], myIssueCount: 0 };
  const [projects, counts, myIssueCount] = await Promise.all([
    getActiveProjects(),
    getProjectCounts(),
    db.issue.count({ where: { assignees: { some: { userId } }, status: { not: "DONE" } } }),
  ]);
  return { projects: projects.map((project) => ({ ...project, openCount: counts.get(project.id)?.open ?? 0 })), myIssueCount };
}
