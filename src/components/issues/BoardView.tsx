import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { formatIssueRef } from "@/lib/issue-ids";
import { utcToday } from "@/lib/issue-due";
import { normalizePriority, normalizeStatus, normalizeType } from "@/lib/issue-tokens";
import { assigneeUsers, issueAssigneeInclude, type IssueAssigneeUser } from "@/lib/issue-assignees";
import { SegmentedLinks } from "@/components/ui/SegmentedLinks";
import { IssueBoard, type BoardIssue, type BoardSubtask } from "./IssueBoard";

const cardSelect = { id: true, publicKey: true, title: true, status: true, assignees: issueAssigneeInclude } as const;

const toSubtask = (row: { id: string; publicKey: string | null; title: string; status: string; assignees: { user: IssueAssigneeUser }[] }): BoardSubtask => ({
    id: row.id,
    publicKey: row.publicKey,
    title: row.title,
    status: normalizeStatus(row.status),
    assignees: assigneeUsers(row.assignees),
});

/** The board for one project, or for every issue when `projectId` is left out. */
export async function BoardView({ projectId, basePath, mine }: { projectId?: string; basePath: string; mine: boolean }) {
    const userId = (await auth())?.user?.id;
    const assignedToMe = mine && !!userId;
    const where = {
        ...(projectId ? { projectId } : {}),
        ...(assignedToMe ? { assignees: { some: { userId } } } : {}),
    };
    const rows = await db.issue.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        select: {
            ...cardSelect,
            priority: true,
            type: true,
            dueDate: true,
            parentIssueId: true,
            parentIssue: { select: { id: true, publicKey: true } },
            categories: { select: { id: true, name: true, color: true }, orderBy: { name: "asc" } },
            project: { select: { name: true, color: true } },
            subtasks: { where, orderBy: { createdAt: "asc" }, select: cardSelect },
            _count: { select: { notes: true } },
        },
    });

    // Subtasks sit inside their parent's card, unless the parent is not on this board.
    const onBoard = new Set(rows.map((row) => row.id));
    const issues: BoardIssue[] = rows
        .filter((row) => !row.parentIssueId || !onBoard.has(row.parentIssueId))
        .map((row) => ({
            ...toSubtask(row),
            priority: normalizePriority(row.priority),
            type: normalizeType(row.type),
            dueDay: row.dueDate?.toISOString().slice(0, 10) ?? null,
            commentCount: row._count.notes,
            categories: row.categories,
            project: projectId ? null : row.project,
            parentRef: row.parentIssueId ? formatIssueRef(row.parentIssue?.publicKey, row.parentIssueId) : null,
            subtasks: row.subtasks.map(toSubtask),
        }));

    return (
        <IssueBoard
            issues={issues}
            today={utcToday()}
            interactive={!!userId}
            assignmentFilter={userId && (
                <SegmentedLinks
                    label="Board assignment filter"
                    items={[
                        { href: basePath, label: "Everyone", active: !assignedToMe },
                        { href: `${basePath}?assignee=me`, label: "Assigned to me", active: assignedToMe },
                    ]}
                />
            )}
        />
    );
}
