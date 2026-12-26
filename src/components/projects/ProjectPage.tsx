import { notFound, redirect } from "next/navigation";
import { Settings2 } from "lucide-react";
import type { ReactNode } from "react";
import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { discordSignInUrl } from "@/lib/auth-urls";
import { canManageProjects, getPermissionContext } from "@/lib/permissions";
import { ISSUE_VIEWS, type IssueViewName } from "@/components/issues/AllIssuesHeader";
import { NewIssueButton } from "@/components/issues/NewIssueButton";
import { buttonClass } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { TabLinks } from "@/components/ui/TabLinks";
import { ProjectDialogButton } from "./ProjectDialog";
import { ProjectIcon } from "./ProjectIcon";

const PATH: Record<IssueViewName, string> = { board: "", list: "/list", backlog: "/backlog" };

/** A project's header and tabs around one of its views. */
export async function ProjectPage({ slug, view, children }: {
    slug: string;
    view: IssueViewName;
    children: (project: { id: string; path: string }) => ReactNode;
}) {
    const path = `/projects/${slug}`;
    const session = await auth();
    if (!session?.user?.id) redirect(discordSignInUrl(path));
    const [project, permissions] = await Promise.all([
        db.project.findUnique({ where: { slug } }),
        getPermissionContext(session.user.id),
    ]);
    if (!project) notFound();

    return (
        <PageContainer maxWidth="100%">
            <PageHeader
                icon={<ProjectIcon project={project} size="md" />}
                title={project.archivedAt ? <span className="flex items-center gap-2">{project.name}<Badge>Archived</Badge></span> : project.name}
                description={project.description}
                actions={
                    <>
                        {canManageProjects(permissions) && (
                            <ProjectDialogButton
                                project={{ id: project.id, slug, name: project.name, color: project.color, icon: project.icon, description: project.description, archived: !!project.archivedAt }}
                                className={buttonClass({ variant: "outline" })}
                            >
                                <Settings2 />
                                Edit project
                            </ProjectDialogButton>
                        )}
                        <NewIssueButton status={view === "backlog" ? "BACKLOG" : undefined} />
                    </>
                }
                tabs={<TabLinks label="Project views" items={ISSUE_VIEWS.map(({ id, label, icon }) => ({ href: path + PATH[id], label, icon, active: id === view }))} />}
            />
            {children({ id: project.id, path })}
        </PageContainer>
    );
}
