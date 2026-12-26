import { Calendar, Clock, Terminal, Tag, UserCircle2 } from "lucide-react";
import { IssueSchedule } from "@/components/schedule/TaskScheduleForm";
import { db } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/../auth";
import {
    saveIssueWorkflow,
    setAssignee,
    toggleIssueResolved,
    updateIssueDiscordPost,
} from "@/app/actions";
import { MarkdownContent } from "@/components/ui/MarkdownContent";
import { IssueCommentPoller } from "@/components/issues/IssueCommentPoller";
import { StartDiscordThread } from "@/components/issues/StartDiscordThread";
import CommentForm from "./components/CommentForm";
import DeleteIssueForm from "./components/DeleteIssueForm";
import { EditIssueDetailsForm } from "./components/EditIssueDetailsForm";
import { SubtasksPanel, type SubtaskRow } from "./components/SubtasksPanel";
import { IssueLinksPanel, type LinkedIssueRow } from "./components/IssueLinksPanel";
import { IssueCommentCard } from "./components/IssueCommentCard";
import { getStaffUsers } from "@/lib/staff";
import {
    canAssignIssues,
    canDeleteIssues,
    canManageNote,
    getPermissionContext,
} from "@/lib/permissions";
import { loadIssueComments } from "@/lib/issue-comments";
import { formatIssueRef } from "@/lib/issue-ids";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Section, Meta, EmptyState } from "@/components/ui/Section";
import { Avatar } from "@/components/ui/Avatar";
import {
    PriorityBadge,
    SeverityBadge,
    StatusBadge,
    TypeBadge,
} from "@/components/views/DataGrid";
import {
    normalizePriority,
    normalizeSeverity,
    normalizeStatus,
    normalizeType,
    type IssueLinkType,
    type IssueStatus,
} from "@/lib/issue-tokens";
import { WorkflowFields } from "./components/WorkflowFields";
import { AssigneeSelect } from "./components/AssigneeSelect";
import { IssueActivityTimeline } from "./components/IssueActivityTimeline";
import { WatchersMeta } from "./components/WatchersMeta";
import Link from "next/link";
import { getActiveProjects } from "@/lib/project-store";
import { projectSummarySelect } from "@/lib/projects";
import { ProjectIcon } from "@/components/projects/ProjectIcon";
import { assigneeUsers, issueAssigneeInclude } from "@/lib/issue-assignees";
import { Badge } from "@/components/ui/Badge";

export default async function IssueDetailsPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const session = await auth();
    const resolvedParams = await params;
    const rawRef = resolvedParams.id;
    const normalizedRef = rawRef.replace(/^#/, "").toLowerCase();

    // Match either the short publicKey or the internal cuid so direct DB links still work.
    const issue = await db.issue.findFirst({
        where: { OR: [{ publicKey: normalizedRef }, { id: rawRef }] },
        include: {
            reporter: true,
            categories: { orderBy: { name: "asc" } },
            assignees: issueAssigneeInclude,
            parentIssue: { select: { id: true, publicKey: true, title: true } },
            project: { select: projectSummarySelect },
            subtasks: {
                select: {
                    id: true,
                    publicKey: true,
                    title: true,
                    status: true,
                    priority: true,
                    type: true,
                },
                orderBy: { createdAt: "asc" },
            },
            outgoingLinks: {
                include: {
                    target: {
                        select: { id: true, publicKey: true, title: true, status: true },
                    },
                },
            },
            watchers: {
                include: {
                    user: { select: { id: true, name: true, image: true } },
                },
                orderBy: { createdAt: "asc" },
            },
        },
    });

    if (!issue) notFound();

    const publicIssueRef = formatIssueRef(issue.publicKey, issue.id);
    if (rawRef !== publicIssueRef) {
        redirect(`/issues/${publicIssueRef}`);
    }

    const { notes: issueNotes, syncWarning: commentSyncWarning } = await loadIssueComments(issue.id, !!session?.user?.id);
    const assignableUsers = await getStaffUsers();
    const permissionContext = await getPermissionContext(session?.user?.id);
    const canEdit = !!session?.user?.id;
    const scheduleCategories = await db.scheduleCategory.findMany({ orderBy: { name: "asc" } });
    const canAssign = canAssignIssues(permissionContext);
    const canDelete = canDeleteIssues(permissionContext);

    const workflowType = normalizeType(issue.type);
    const workflowPriority = normalizePriority(issue.priority);
    const workflowSeverity = normalizeSeverity(issue.severity);
    const workflowStatus = normalizeStatus(issue.status);

    const subtasks: SubtaskRow[] = (issue as any).subtasks.map((s: any) => ({
        id: s.id,
        issueRef: formatIssueRef(s.publicKey, s.id),
        title: s.title,
        status: normalizeStatus(s.status),
        priority: normalizePriority(s.priority),
        type: normalizeType(s.type),
    }));

    const links: LinkedIssueRow[] = ((issue as any).outgoingLinks || []).map((l: any) => ({
        linkId: l.id,
        type: l.type as IssueLinkType,
        targetId: l.target.id,
        targetIssueRef: formatIssueRef(l.target.publicKey, l.target.id),
        targetTitle: l.target.title,
        targetStatus: normalizeStatus(l.target.status) as IssueStatus,
    }));

    // Projects are for signed-in staff, although the issue itself is public.
    const issueProject = canEdit ? issue.project : null;
    const activeProjects = canEdit ? await getActiveProjects() : [];
    const projects = issueProject && !activeProjects.some((project) => project.id === issueProject.id) ? [...activeProjects, issueProject] : activeProjects;

    return (
        <div className="flex flex-col md:h-full md:min-h-0 md:flex-row md:overflow-hidden">
            {/* Main column */}
            <div className="min-w-0 md:flex-1 md:overflow-y-auto md:border-r md:border-border">
                <div className="mx-auto w-full max-w-3xl px-6 py-6 space-y-6">
                    {(issueProject || issue.parentIssue) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            {issueProject && (
                                <Link href={`/projects/${issueProject.slug}`} className="inline-flex items-center gap-1.5 rounded-sm font-medium hover:text-foreground focus-ring">
                                    <ProjectIcon project={issueProject} />
                                    {issueProject.name}
                                </Link>
                            )}
                            {issue.parentIssue && (
                                <Link href={`/issues/${formatIssueRef(issue.parentIssue.publicKey, issue.parentIssue.id)}`} className="min-w-0 truncate rounded-sm hover:text-foreground focus-ring">
                                    Subtask of {issue.parentIssue.title}
                                </Link>
                            )}
                        </div>
                    )}

                    {/* Title + badges */}
                    <div className="space-y-3">
                        <h1 className="text-2xl font-semibold leading-tight tracking-[-0.015em] text-balance text-foreground">
                            {issue.title}
                        </h1>
                        <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={workflowStatus} />
                            <PriorityBadge priority={workflowPriority} />
                            <TypeBadge type={workflowType} />
                            <SeverityBadge severity={workflowSeverity} />
                            {issue.storyPoints != null && (
                                <Badge>
                                    {issue.storyPoints} pts
                                </Badge>
                            )}
                        </div>
                    </div>

                    {/* The report, read as one document */}
                    {issue.description && (
                        <section aria-label="Description" className="prose prose-sm dark:prose-invert max-w-none leading-relaxed text-foreground">
                            <MarkdownContent content={issue.description} />
                        </section>
                    )}

                    {issue.reproductionSteps && (
                        <section>
                            <h2 className="text-sm font-semibold text-foreground">Steps to reproduce</h2>
                            <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                                {issue.reproductionSteps}
                            </p>
                        </section>
                    )}

                    {issue.expectedBehavior && (
                        <section>
                            <h2 className="text-sm font-semibold text-foreground">Expected behavior</h2>
                            <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                                {issue.expectedBehavior}
                            </p>
                        </section>
                    )}

                    {(issue.resourceName || issue.serverVersion) && (
                        <div className="flex flex-wrap gap-x-10 gap-y-3">
                            {issue.resourceName && (
                                <Meta label="Resource"><span className="font-mono">{issue.resourceName}</span></Meta>
                            )}
                            {issue.serverVersion && (
                                <Meta label="Server / build"><span className="font-mono">{issue.serverVersion}</span></Meta>
                            )}
                        </div>
                    )}

                    <IssueSchedule id={issue.id} startDate={issue.startDate?.toISOString().slice(0, 10) ?? ""} dueDate={issue.dueDate?.toISOString().slice(0, 10) ?? ""} selected={issue.categories} categories={scheduleCategories} canEdit={canEdit} />

                    {canEdit && (
                        <EditIssueDetailsForm
                            issue={{
                                id: issue.id,
                                title: issue.title,
                                description: issue.description,
                                priority: issue.priority,
                                severity: issue.severity,
                                tags: issue.tags,
                                label: issue.label,
                                dueDate: issue.dueDate,
                                storyPoints: issue.storyPoints,
                                resourceName: issue.resourceName,
                                serverVersion: issue.serverVersion,
                                reproductionSteps: issue.reproductionSteps,
                                expectedBehavior: issue.expectedBehavior,
                                environment: issue.environment,
                            }}
                        />
                    )}

                    {/* Activity */}
                    <div className="space-y-3">
                        <h2 className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
                            Activity
                            <span className="text-xs font-normal text-muted-foreground">
                                {issueNotes.length} comment{issueNotes.length === 1 ? "" : "s"}
                            </span>
                        </h2>

                        <div className="space-y-3">
                            {commentSyncWarning && <p role="status" className="text-xs text-warning-ink">Discord comments could not be refreshed. Showing stored comments; refresh to retry.</p>}
                            {issueNotes.map((note: any) => (
                                <IssueCommentCard
                                    key={note.id}
                                    issueId={issue.id}
                                    canManage={canManageNote(permissionContext, note.authorId)}
                                    note={{
                                        id: note.id,
                                        content: note.content,
                                        createdAt: note.createdAt.toISOString(),
                                        source: note.source,
                                        internal: note.internal,
                                        discordSyncStatus: note.discordSyncStatus,
                                        discordMessageId: note.discordMessageId,
                                        discordThreadId: issue.discordThreadId,
                                        discordGuildId: typeof note.discordDelivery?.guildId === "string" ? note.discordDelivery.guildId : null,
                                        author: {
                                            id: note.author.id,
                                            name: note.author.name,
                                            image: note.author.image,
                                        },
                                    }}
                                />
                            ))}
                            {issueNotes.length === 0 && (
                                <EmptyState
                                    title="No comments yet"
                                    description={canEdit ? "Add what you found below. People watching this issue are notified." : "Sign in with edit access to comment."}
                                />
                            )}
                        </div>

                        {canEdit && (
                            <CommentForm
                                linkedDiscord={!!issue.discordThreadId}
                                issueId={issue.id}
                                currentUserImage={session?.user?.image || null}
                                users={assignableUsers}
                            />
                        )}
                    </div>

                    <div className="space-y-3">
                        <h2 className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
                            Change log
                        </h2>
                        <IssueCommentPoller />
                        {canAssign && !issue.discordThreadId && <StartDiscordThread issueId={issue.id} />}
                        <IssueActivityTimeline issueId={issue.id} />
                    </div>
                </div>
            </div>

            {/* Sidebar */}
            <aside className="w-full shrink-0 border-t border-border p-4 md:w-80 md:border-t-0 md:overflow-y-auto">
                <div className="space-y-3">
                    <h2 className="sr-only">Properties</h2>

                                        {canEdit && (
                        <Section title="Workflow" defaultOpen>
                            <WorkflowFields
                                issueId={issue.id}
                                defaultType={workflowType}
                                defaultPriority={workflowPriority}
                                defaultSeverity={workflowSeverity}
                                defaultStatus={workflowStatus}
                                defaultProjectId={issue.projectId}
                                projects={projects}
                            />
                        </Section>
                    )}

                    {canEdit && canAssign && (
                        <Section title="Assignees" defaultOpen>
                            <AssigneeSelect
                                key={issue.assignees.map(row => row.userId).join(",")}
                                issueId={issue.id}
                                defaultValues={issue.assignees.map(row => row.userId)}
                                currentUserId={session?.user?.id ?? null}
                                users={[...assignableUsers, ...assigneeUsers(issue.assignees).filter(user => !assignableUsers.some(option => option.id === user.id))]}
                            />
                        </Section>
                    )}

                    <Section title="People" defaultOpen>
                        <div className="space-y-3">
                            <Meta label="Reporter">
                                <div className="flex items-center gap-2">
                                    <Avatar
                                        src={issue.reporter?.image}
                                        name={issue.reporter?.name}
                                        size="sm"
                                    />
                                    <span className="text-sm">
                                        {issue.reporter?.name || (
                                            <span className="text-subtle-foreground">Unknown</span>
                                        )}
                                    </span>
                                </div>
                            </Meta>

                            <Meta label="Assignees">
                                {issue.assignees.length > 0 ? (
                                    <div className="space-y-2">{issue.assignees.map(({ user }) => <div key={user.id} className="flex items-center gap-2">
                                        <Avatar
                                            src={user.image}
                                            name={user.name}
                                            size="sm"
                                        />
                                        <span className="text-sm">{user.name || user.id}</span>
                                    </div>)}
                                    </div>
                                ) : (
                                    <span className="text-sm text-subtle-foreground">Unassigned</span>
                                )}
                            </Meta>

                            <WatchersMeta
                                issueId={issue.id}
                                currentUserId={session?.user?.id ?? null}
                                watchers={issue.watchers.map((row) => ({
                                    id: row.user.id,
                                    name: row.user.name,
                                    image: row.user.image,
                                }))}
                            />
                        </div>
                    </Section>

                    <SubtasksPanel
                        parentIssueId={issue.id}
                        subtasks={subtasks}
                        canEdit={canEdit && !(issue as any).parentIssueId}
                    />

                    <IssueLinksPanel sourceId={issue.id} links={links} canEdit={canEdit} />

                    {canEdit && (
                        <Section title="Resolve" defaultOpen>
                            <form
                                action={toggleIssueResolved}
                                className="flex items-center justify-between gap-2"
                            >
                                <input type="hidden" name="issueId" value={issue.id} />
                                <input
                                    type="hidden"
                                    name="resolved"
                                    value={workflowStatus === "DONE" ? "false" : "true"}
                                />
                                <p className="text-xs text-muted-foreground">
                                    {workflowStatus === "DONE"
                                        ? "Issue is resolved."
                                        : "Mark as resolved."}
                                </p>
                                <Button
                                    type="submit"
                                    variant={workflowStatus === "DONE" ? "outline" : "success"}
                                    size="xs"
                                >
                                    {workflowStatus === "DONE" ? "Reopen" : "Resolve"}
                                </Button>
                            </form>
                        </Section>
                    )}

                    <Section title="Core info">
                        <div className="space-y-3">
                            {issue.dueDate && (
                                <Meta label="Due date">
                                    <div className="flex items-center gap-2 text-sm">
                                        <Calendar className="h-3.5 w-3.5 text-primary" />
                                        {new Intl.DateTimeFormat("en-US", {
                                            dateStyle: "medium",
                                        }).format(issue.dueDate)}
                                    </div>
                                </Meta>
                            )}

                            {(issue.tags || issue.label) && (
                                <Meta
                                    label={`Tags${issue.label ? ` · ${issue.label}` : ""}`}
                                >
                                    {issue.tags ? (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {issue.tags.split(",").map((tag: string) => {
                                                const t = tag.trim();
                                                if (!t) return null;
                                                return (
                                                    <span
                                                        key={t}
                                                        className="inline-flex items-center gap-1 rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary"
                                                    >
                                                        <Tag className="h-2.5 w-2.5 opacity-70" />
                                                        {t}
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <span className="text-sm text-subtle-foreground">—</span>
                                    )}
                                </Meta>
                            )}
                        </div>
                    </Section>

                    <Section title="Debug & integrations" defaultOpen={false}>
                        <div className="space-y-3">
                            {issue.environment && (
                                <Meta label="Environment">
                                    <div className="flex items-center gap-2 text-sm">
                                        <Terminal className="h-3.5 w-3.5 text-muted-foreground" />
                                        <span className="truncate" title={issue.environment}>
                                            {issue.environment}
                                        </span>
                                    </div>
                                </Meta>
                            )}

                            <Meta label="Discord forum post">
                                <form action={updateIssueDiscordPost} className="space-y-2">
                                    <input type="hidden" name="issueId" value={issue.id} />
                                    <Input
                                        name="discordPostId"
                                        defaultValue={issue.discordThreadId || ""}
                                        placeholder="Paste post link or post ID"
                                        className="font-mono text-xs"
                                    />
                                    <Button type="submit" size="xs" variant="outline">
                                        Save post link
                                    </Button>
                                </form>
                                {issue.discordThreadId && (
                                    <p className="mt-2 text-xs font-mono break-all text-muted-foreground">
                                        Post ID: {issue.discordThreadId}
                                    </p>
                                )}
                            </Meta>
                        </div>
                    </Section>

                    <Section title="Timeline" defaultOpen={false}>
                        <div className="space-y-3">
                            <Meta label="Created">
                                <div className="flex items-center gap-2 text-sm">
                                    <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                                    {new Intl.DateTimeFormat("en-US", {
                                        dateStyle: "medium",
                                    }).format(issue.createdAt)}
                                </div>
                            </Meta>
                            <Meta label="Updated">
                                <div className="flex items-center gap-2 text-sm">
                                    <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                                    {new Intl.DateTimeFormat("en-US", {
                                        dateStyle: "medium",
                                    }).format(issue.updatedAt)}
                                </div>
                            </Meta>
                        </div>
                    </Section>

                    {canEdit && canDelete && (
                        <Section title="Danger zone" defaultOpen={false}>
                            <DeleteIssueForm issueId={issue.id} />
                        </Section>
                    )}
                </div>
            </aside>
        </div>
    );
}
