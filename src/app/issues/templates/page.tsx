import { redirect } from "next/navigation";
import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { discordSignInUrl } from "@/lib/auth-urls";
import {
  canAccessSettings,
  getPermissionContext,
  requirePermission,
} from "@/lib/permissions";
import { ensureDefaultIssueTemplates } from "@/lib/issue-template-store";
import { toIssueTemplateSummary } from "@/lib/issue-templates";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { FileText } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { TemplatesManager } from "./TemplatesManager";
import { ButtonLink } from "@/components/ui/Button";

export default async function IssueTemplatesPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect(discordSignInUrl("/issues/templates"));
  }

  const permissions = await getPermissionContext(session.user.id);
  const denied = requirePermission(
    canAccessSettings(permissions),
    "You do not have permission to manage issue templates."
  );
  if (denied) {
    return (
      <PageContainer maxWidth="48rem">
        <PageHeader
          title="Issue templates"
          description="Access is limited to Owner and Admin."
        />
        <Card className="border-danger/30">
          <CardBody className="text-sm text-danger-ink">{denied.error}</CardBody>
        </Card>
      </PageContainer>
    );
  }

  await ensureDefaultIssueTemplates();
  const templates = await db.issueTemplate.findMany({
    orderBy: [{ archivedAt: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
  });

  return (
    <PageContainer maxWidth="48rem">
      <PageHeader icon={<AreaIcon icon={FileText} />}
        title="Issue templates"
        description="Named prefills for /issues/new. Using a template is optional."
        actions={
          <ButtonLink
            href="/issues/new"
            variant="outline"
          >
            New issue
          </ButtonLink>
        }
      />
      <TemplatesManager templates={templates.map(toIssueTemplateSummary)} />
    </PageContainer>
  );
}
