import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { formatIssueRef } from "@/lib/issue-ids";
import { utcToday } from "@/lib/issue-due";
import { normalizePriority, normalizeType } from "@/lib/issue-tokens";
import { ensureMissingBacklogRanks } from "@/lib/issue-backlog";
import { assigneeUsers, issueAssigneeInclude } from "@/lib/issue-assignees";
import { BacklogRankedList } from "./BacklogRankedList";

/** The ranked backlog for one project, or for every issue when `projectId` is left out. Both share one order. */
export async function BacklogView({ projectId }: { projectId?: string }) {
    const signedIn = !!(await auth())?.user?.id;
    await ensureMissingBacklogRanks();
    const rows = await db.issue.findMany({
        where: { status: "BACKLOG", ...(projectId ? { projectId } : {}) },
        include: {
            assignees: issueAssigneeInclude,
            parentIssue: { select: { id: true, publicKey: true } },
            project: { select: { name: true, color: true } },
            _count: { select: { subtasks: true } },
        },
        orderBy: [{ backlogRank: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    });

    return (
        <>
            {!signedIn && <p className="text-xs text-warning-ink">Sign in to reorder the backlog.</p>}
            <BacklogRankedList
                interactive={signedIn}
                today={utcToday()}
                issues={rows.map((row) => ({
                    id: row.id,
                    publicKey: row.publicKey,
                    title: row.title,
                    type: normalizeType(row.type),
                    priority: normalizePriority(row.priority),
                    assignees: assigneeUsers(row.assignees),
                    dueDay: row.dueDate?.toISOString().slice(0, 10) ?? null,
                    storyPoints: row.storyPoints,
                    parentIssueRef: row.parentIssue ? formatIssueRef(row.parentIssue.publicKey, row.parentIssue.id) : null,
                    subtaskCount: row._count.subtasks,
                    // Projects are for signed-in staff; the public backlog leaves them out.
                    project: signedIn && !projectId ? row.project : null,
                }))}
            />
        </>
    );
}
