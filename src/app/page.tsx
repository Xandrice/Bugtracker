import { markdownPreview } from "@/lib/markdown-preview";
import Link from "next/link";
import { LayoutDashboard, AlertTriangle, ArrowRight, KanbanSquare, ListTodo, UserCircle2 } from "lucide-react";
import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { HOME_HERO_SUBTITLE } from "@/lib/site";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { formatIssueRef } from "@/lib/issue-ids";
import { StatusBadge } from "@/components/views/DataGrid";
import { normalizeStatus } from "@/lib/issue-tokens";
import { StatStrip } from "@/components/ui/StatStrip";
import { Avatar } from "@/components/ui/Avatar";
import { issueAssigneeInclude } from "@/lib/issue-assignees";
import { ButtonLink } from "@/components/ui/Button";
import { getActiveProjects, getProjectCounts } from "@/lib/project-store";
import { ProjectIcon } from "@/components/projects/ProjectIcon";
import { ProjectProgress } from "@/components/projects/ProjectProgress";
import { enumLabel } from "@/lib/enum-label";

export default async function DashboardPage() {
  const session = await auth();
  const userId = session?.user?.id;

  const [
    activeCount,
    backlogCount,
    urgentCount,
    unassignedCount,
    myAssignedCount,
    recentIssues,
    recentComments,
    activeIncidents,
    projects,
    projectCounts,
  ] = await Promise.all([
    db.issue.count({
      where: { status: { in: ["OPEN", "IN_PROGRESS", "REVIEW"] } },
    }),
    db.issue.count({ where: { status: "BACKLOG" } }),
    db.issue.count({
      where: { priority: "URGENT", status: { not: "DONE" } },
    }),
    db.issue.count({
      where: { assignees: { none: {} }, status: "OPEN" },
    }),
    userId
      ? db.issue.count({
          where: { assignees: { some: { userId } }, status: { not: "DONE" } },
        })
      : Promise.resolve(0),
    db.issue.findMany({
      take: 8,
      orderBy: { updatedAt: "desc" },
      include: { assignees: issueAssigneeInclude },
    }),
    db.note.findMany({
      where: { issueId: { not: null }, ...(userId ? {} : { internal: false }) },
      take: 6,
      orderBy: { createdAt: "desc" },
      include: {
        author: true,
        issue: { select: { id: true, publicKey: true, title: true } },
      },
    }),
    userId ? (db as any).incident.findMany({
      where: { status: { not: "RESOLVED" } },
      take: 3,
      orderBy: { updatedAt: "desc" },
      include: { assignee: true },
    }) : Promise.resolve([]),
    userId ? getActiveProjects() : [],
    getProjectCounts(),
  ]);

  return (
    <PageContainer>
      <PageHeader icon={<AreaIcon icon={LayoutDashboard} />}
        title="Home"
        description={HOME_HERO_SUBTITLE}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ButtonLink
              href="/boards/triage"
              variant="outline"
            >
              <KanbanSquare />
              Triage
            </ButtonLink>
            <ButtonLink
              href="/issues"
              variant="outline"
            >
              <ListTodo />
              All issues
            </ButtonLink>
          </div>
        }
      />

      {activeIncidents.length > 0 && (
        <Card className="border-warning/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle aria-hidden="true" className="h-4 w-4 text-warning" />
              Active incidents
            </CardTitle>
            <Link
              href="/incidents"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardBody className="divide-y divide-border p-0">
            {activeIncidents.map((incident: any) => (
              <Link
                key={incident.id}
                href={`/incidents/${incident.id}`}
                className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-foreground/4"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-foreground">
                    {incident.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {enumLabel(incident.status)} · {enumLabel(incident.severity)}
                  </p>
                </div>
                {incident.assignee && (
                  <Avatar
                    src={incident.assignee.image}
                    name={incident.assignee.name}
                    size="xs"
                  />
                )}
              </Link>
            ))}
          </CardBody>
        </Card>
      )}

      <StatStrip
        items={[
          { label: "Active", value: activeCount, href: "/boards/main" },
          { label: "Urgent", value: urgentCount, href: "/issues?priority=URGENT" },
          { label: "Unassigned", value: unassignedCount, href: "/boards/triage" },
          { label: "Assigned to you", value: myAssignedCount, href: "/issues/me" },
          { label: "Backlog", value: backlogCount, href: "/issues/backlog" },
        ]}
      />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent issues</CardTitle>
            <Link
              href="/issues"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardBody className="divide-y divide-border p-0">
            {recentIssues.length === 0 ? (
              <p className="px-4 py-6 text-[13px] text-muted-foreground">No issues yet. New reports show up here.</p>
            ) : (
              recentIssues.map((issue) => {
                const issueRef = formatIssueRef(issue.publicKey, issue.id);
                return (
                  <Link
                    key={issue.id}
                    href={`/issues/${issueRef}`}
                    className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-foreground/4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">
                          {issueRef}
                        </span>
                        <StatusBadge status={normalizeStatus(issue.status)} />
                      </div>
                      <p className="truncate text-[13px] font-medium text-foreground">
                        {issue.title}
                      </p>
                    </div>
                    {issue.assignees.length > 0 ? (
                      <span className="flex shrink-0 items-center gap-1" title={issue.assignees.map(({ user }) => user.name || user.id).join(", ")}>
                        {issue.assignees.slice(0, 3).map(({ user }) => <Avatar key={user.id} src={user.image} name={user.name} size="xs" />)}
                        {issue.assignees.length > 3 && <span className="text-xs text-muted-foreground">+{issue.assignees.length - 3}</span>}
                      </span>
                    ) : (
                      <UserCircle2 className="h-4 w-4 text-subtle-foreground" />
                    )}
                  </Link>
                );
              })
            )}
          </CardBody>
        </Card>

        <div className="space-y-4">
          {projects.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Projects</CardTitle>
                <Link
                  href="/projects"
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                >
                  View all <ArrowRight className="h-3 w-3" />
                </Link>
              </CardHeader>
              <CardBody className="divide-y divide-border p-0">
                {projects.map((project) => {
                  const { open, done } = projectCounts.get(project.id) ?? { open: 0, done: 0 };
                  return (
                    <Link
                      key={project.id}
                      href={`/projects/${project.slug}`}
                      className="grid grid-cols-2 items-center gap-4 px-4 py-2.5 transition-colors hover:bg-foreground/4"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <ProjectIcon project={project} />
                        <span className="truncate text-[13px] font-medium text-foreground">{project.name}</span>
                      </span>
                      <ProjectProgress open={open} done={done} />
                    </Link>
                  );
                })}
              </CardBody>
            </Card>
          )}

        <Card>
          <CardHeader>
            <CardTitle>Recent comments</CardTitle>
          </CardHeader>
          <CardBody className="divide-y divide-border p-0">
            {recentComments.length === 0 ? (
              <p className="px-4 py-6 text-[13px] text-muted-foreground">No comments yet.</p>
            ) : (
              recentComments.map((comment: any) => {
                const issueRef = comment.issue
                  ? formatIssueRef(comment.issue.publicKey, comment.issue.id)
                  : null;
                return (
                  <Link
                    key={comment.id}
                    href={issueRef ? `/issues/${issueRef}` : "/issues"}
                    className="block px-4 py-2.5 transition-colors hover:bg-foreground/4"
                  >
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Avatar
                        src={comment.author?.image}
                        name={comment.author?.name}
                        size="xs"
                      />
                      <span className="font-medium text-foreground">
                        {comment.author?.name || "Someone"}
                      </span>
                      <span>on</span>
                      <span className="font-mono">{issueRef}</span>
                      <span className="ml-auto">
                        {new Intl.DateTimeFormat("en-US", {
                          month: "short",
                          day: "numeric",
                        }).format(comment.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {markdownPreview(comment.content)}
                    </p>
                  </Link>
                );
              })
            )}
          </CardBody>
        </Card>
        </div>
      </div>
    </PageContainer>
  );
}
