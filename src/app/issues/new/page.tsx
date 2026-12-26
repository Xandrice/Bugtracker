import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { canAccessSettings, getPermissionContext } from "@/lib/permissions";
import { ensureDefaultIssueTemplates } from "@/lib/issue-template-store";
import {
  findIssueTemplate,
  toIssueTemplateSummary,
} from "@/lib/issue-templates";
import { normalizeType } from "@/lib/issue-tokens";
import { getActiveProjects } from "@/lib/project-store";
import { NewIssueForm } from "./NewIssueForm";

export default async function NewIssuePage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; status?: string; template?: string; description?: string; project?: string }>;
}) {
  const params = await searchParams;
  const [session] = await Promise.all([auth(), ensureDefaultIssueTemplates()]);
  const [permissions, projects, templates] = await Promise.all([
    getPermissionContext(session?.user?.id),
    session?.user?.id ? getActiveProjects() : [],
    db.issueTemplate.findMany({
      where: { archivedAt: null },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);
  const selected = findIssueTemplate(templates, params.template);

  return (
    <NewIssueForm
      key={`${selected?.id ?? "none"}-${params.status === "BACKLOG" ? "backlog" : "open"}-${normalizeType(params.type ?? "BUG")}`}
      evidenceDescription={params.description?.slice(0, 10000)}
      templates={templates.map(toIssueTemplateSummary)}
      selectedTemplate={selected ? toIssueTemplateSummary(selected) : null}
      createInBacklog={params.status === "BACKLOG"}
      fallbackType={normalizeType(params.type ?? "BUG")}
      projects={projects}
      initialProjectId={projects.find((project) => project.slug === params.project)?.id}
      canManageTemplates={canAccessSettings(permissions)}
    />
  );
}
