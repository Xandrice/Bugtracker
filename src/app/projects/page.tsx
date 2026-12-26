import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, FolderKanban, Plus } from "lucide-react";
import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { discordSignInUrl } from "@/lib/auth-urls";
import { canManageProjects, getPermissionContext } from "@/lib/permissions";
import { getProjectCounts } from "@/lib/project-store";
import { NO_PROJECT } from "@/lib/projects";
import { buttonClass } from "@/components/ui/Button";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/Section";
import { ProjectDialogButton } from "@/components/projects/ProjectDialog";
import { AreaIcon, ProjectIcon } from "@/components/projects/ProjectIcon";
import { ProjectProgress } from "@/components/projects/ProjectProgress";

export const metadata = { title: "Projects" };

export default async function ProjectsPage() {
    const session = await auth();
    if (!session?.user?.id) redirect(discordSignInUrl("/projects"));
    const [permissions, projects, counts] = await Promise.all([
        getPermissionContext(session.user.id),
        db.project.findMany({ orderBy: { name: "asc" } }),
        getProjectCounts(),
    ]);
    const canManage = canManageProjects(permissions);
    const active = projects.filter((project) => !project.archivedAt);
    const archived = projects.filter((project) => project.archivedAt);
    const unsorted = counts.get(null)?.open ?? 0;
    const newProject = canManage && (
        <ProjectDialogButton className={buttonClass({ variant: "primary" })}>
            <Plus />
            New project
        </ProjectDialogButton>
    );

    return (
        <PageContainer>
            <PageHeader icon={<AreaIcon icon={FolderKanban} />} title="Projects" description="Group related issues, each with its own board, list and backlog." actions={newProject} />

            {active.length === 0 ? (
                <EmptyState
                    className="aui-card"
                    title="No projects yet"
                    description={canManage ? "Create one, then move issues into it from the list view: select them and choose a project." : "An owner, admin or developer can create the first one."}
                    action={newProject}
                />
            ) : (
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {active.map((project) => {
                        const { open, done } = counts.get(project.id) ?? { open: 0, done: 0 };
                        return (
                            <li key={project.id}>
                                <Link href={`/projects/${project.slug}`} className="flex h-full flex-col gap-3 aui-card p-4 transition-colors hover:border-border-strong focus-ring">
                                    <span className="flex items-center gap-3">
                                        <ProjectIcon project={project} size="md" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-sm font-semibold text-foreground">{project.name}</span>
                                            <span className="text-xs text-muted-foreground">{open} open</span>
                                        </span>
                                    </span>
                                    {project.description && <span className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">{project.description}</span>}
                                    <span className="mt-auto"><ProjectProgress open={open} done={done} /></span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}

            {active.length > 0 && unsorted > 0 && (
                <Link href={`/issues?project=${NO_PROJECT}`} className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground focus-ring">
                    {unsorted} open {unsorted === 1 ? "issue isn’t" : "issues aren’t"} in a project. Sort {unsorted === 1 ? "it" : "them"}
                    <ArrowRight className="h-3.5 w-3.5" />
                </Link>
            )}

            {archived.length > 0 && (
                <details className="group">
                    <summary className="w-fit cursor-pointer rounded-sm text-[13px] text-muted-foreground hover:text-foreground focus-ring">Archived projects ({archived.length})</summary>
                    <ul className="mt-2 divide-y divide-border aui-card">
                        {archived.map((project) => (
                            <li key={project.id}>
                                <Link href={`/projects/${project.slug}`} className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-foreground hover:bg-foreground/4">
                                    <ProjectIcon project={project} />
                                    {project.name}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
        </PageContainer>
    );
}
