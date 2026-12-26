import Link from "next/link";
import { AlertTriangle, Plus } from "lucide-react";
import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { Badge } from "@/components/ui/Badge";
import { canManageIncidents, getPermissionContext } from "@/lib/permissions";
import { ButtonLink } from "@/components/ui/Button";
import { enumLabel } from "@/lib/enum-label";

export default async function IncidentsPage() {
  const session = await auth();
  const permissions = await getPermissionContext(session?.user?.id);
  const canManage = canManageIncidents(permissions);

  const incidents = await (db as any).incident.findMany({
    orderBy: { updatedAt: "desc" },
    include: { assignee: true, reporter: true },
  });

  return (
    <PageContainer>
      <PageHeader icon={<AreaIcon icon={AlertTriangle} />}
        title="Incidents"
        description="Track active outages and operational incidents."
        actions={
          canManage ? (
            <ButtonLink
              href="/incidents/new"
              variant="primary"
            >
              <Plus />
              New incident
            </ButtonLink>
          ) : undefined
        }
      />

      <div className="overflow-x-auto aui-card">
        <table className="aui-table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Status</th>
              <th>Severity</th>
              <th>Assignee</th>
            </tr>
          </thead>
          <tbody>
            {incidents.map((incident: any) => (
              <tr key={incident.id}>
                <td>
                  <Link href={`/incidents/${incident.id}`} className="font-medium hover:text-primary">
                    {incident.title}
                  </Link>
                </td>
                <td>
                  <Badge tone={incident.status === "RESOLVED" ? "success" : "warning"}>
                    {enumLabel(incident.status)}
                  </Badge>
                </td>
                <td>{enumLabel(incident.severity)}</td>
                <td>
                  {incident.assignee?.name || "Unassigned"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {incidents.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">No incidents recorded.</p>
        )}
      </div>
    </PageContainer>
  );
}
