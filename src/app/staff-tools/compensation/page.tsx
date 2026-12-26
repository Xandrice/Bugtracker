import Link from "next/link";
import { Banknote, Plus } from "lucide-react";
import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { Card, CardBody } from "@/components/ui/Card";
import { SegmentedLinks } from "@/components/ui/SegmentedLinks";
import { Badge } from "@/components/ui/Badge";
import {
  canManageCompensation,
  canViewCompensation,
  getPermissionContext,
  requirePermission,
} from "@/lib/permissions";
import { discordSignInUrl } from "@/lib/auth-urls";
import { redirect } from "next/navigation";
import {
  COMPENSATION_STATUSES,
  compensationItemsFromJson,
  compensationStatusLabel,
  compensationStatusTone,
  formatMoneyAmount,
  isCompensationStatus,
} from "@/lib/compensation";
import { ButtonLink } from "@/components/ui/Button";

const FILTERS = ["ALL", ...COMPENSATION_STATUSES] as const;

export default async function CompensationQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect(discordSignInUrl("/staff-tools/compensation"));
  }

  const permissions = await getPermissionContext(session.user.id);
  const denied = requirePermission(
    canViewCompensation(permissions),
    "You do not have permission to view the compensation queue."
  );
  if (denied) {
    return (
      <PageContainer>
        <PageHeader
          title="Compensation"
          description="Access is limited to staff roles."
        />
        <Card className="border-danger/30">
          <CardBody className="text-sm text-danger-ink">{denied.error}</CardBody>
        </Card>
      </PageContainer>
    );
  }

  const canManage = canManageCompensation(permissions);
  const statusParam = ((await searchParams).status || "OPEN").trim().toUpperCase();
  const statusFilter =
    statusParam === "ALL" ? undefined : isCompensationStatus(statusParam) ? statusParam : "OPEN";

  const requests = await db.compensationRequest.findMany({
    where: statusFilter ? { status: statusFilter } : undefined,
    orderBy: { updatedAt: "desc" },
    include: {
      requester: { select: { name: true } },
      assignee: { select: { name: true } },
      resolver: { select: { name: true } },
      payer: { select: { name: true } },
    },
  });

  return (
    <PageContainer>
      <PageHeader icon={<AreaIcon icon={Banknote} />}
        title="Compensation"
        description="Queue refunds for lost items, wipes, or bug loss. Approve here; pay out in-game / txAdmin."
        actions={
          canManage ? (
            <ButtonLink
              href="/staff-tools/compensation/new"
              variant="primary"
            >
              <Plus />
              New request
            </ButtonLink>
          ) : undefined
        }
      />

      <SegmentedLinks
        label="Request status"
        items={FILTERS.map((status) => ({
          href: `/staff-tools/compensation?status=${status}`,
          label: status === "ALL" ? "All" : compensationStatusLabel(status),
          active: statusFilter ? status === statusFilter : status === "ALL",
        }))}
      />

      <div className="overflow-x-auto aui-card">
        <table className="aui-table">
          <thead>
            <tr>
              <th>Player</th>
              <th>Reason</th>
              <th>Payout</th>
              <th>Status</th>
              <th>Requested by</th>
              <th>Assigned</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((request) => {
              const items = compensationItemsFromJson(request.items);
              return (
                <tr key={request.id}>
                  <td>
                    <Link
                      href={`/staff-tools/compensation/${request.id}`}
                      className="font-medium hover:text-primary"
                    >
                      {request.playerName || request.playerIdentifier}
                    </Link>
                    <p className="font-mono text-xs text-muted-foreground">
                      {request.playerIdentifier}
                    </p>
                  </td>
                  <td className="text-muted-foreground">
                    <span className="line-clamp-2 text-foreground">{request.reason}</span>
                  </td>
                  <td className="text-muted-foreground">
                    <div className="space-y-0.5">
                      {request.cashAmount != null && <p>Cash {formatMoneyAmount(request.cashAmount)}</p>}
                      {request.bankAmount != null && <p>Bank {formatMoneyAmount(request.bankAmount)}</p>}
                      {items.length > 0 && (
                        <p>
                          {items.length} item{items.length === 1 ? "" : "s"}
                        </p>
                      )}
                    </div>
                  </td>
                  <td>
                    <Badge tone={compensationStatusTone(request.status)}>
                      {compensationStatusLabel(request.status)}
                    </Badge>
                  </td>
                  <td>{request.requester?.name || "Staff"}</td>
                  <td>{request.assignee?.name || "Unassigned"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {requests.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            {statusFilter
              ? `No ${compensationStatusLabel(statusFilter).toLowerCase()} compensation requests.`
              : "No compensation requests yet."}
          </p>
        )}
      </div>

      {!canManage && (
        <p className="text-xs text-muted-foreground">
          Filing and approval require manage-player permission or an Admin / Moderator role.
        </p>
      )}
    </PageContainer>
  );
}
