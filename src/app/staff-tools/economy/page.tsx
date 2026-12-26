import { redirect } from "next/navigation";
import { Coins, RefreshCcw } from "lucide-react";
import { auth } from "@/../auth";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import {
  canRefreshStaffSchema,
  canViewStaffEconomy,
  canViewStaffPlayers,
  canViewStaffVehicles,
  getPermissionContext,
  requirePermission,
} from "@/lib/permissions";
import { getStaffToolsSnapshot } from "@/lib/fivem-db";
import { discordSignInUrl } from "@/lib/auth-urls";
import { refreshStaffSchemaAction } from "../actions";
import { StaffToolsNav } from "@/components/staff/StaffToolsNav";
import { StatStrip } from "@/components/ui/StatStrip";

function formatCurrency(value: number | null): string {
  if (value == null) return "N/A";
  return `$${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value)}`;
}

export default async function StaffEconomyPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect(discordSignInUrl("/staff-tools/economy"));
  }

  const permissions = await getPermissionContext(session.user.id);
  const canRefreshSchema = canRefreshStaffSchema(permissions);
  const showPlayersLink = canViewStaffPlayers(permissions);
  const showVehiclesLink = canViewStaffVehicles(permissions);
  const denied = requirePermission(
    canViewStaffEconomy(permissions),
    "You do not have permission to access economy staff tools."
  );
  if (denied) {
    return (
      <PageContainer>
        <PageHeader
          title="Staff tools"
          description="Access is limited to staff roles."
        />
        <Card className="border-danger/30">
          <CardBody className="text-sm text-danger-ink">{denied.error}</CardBody>
        </Card>
      </PageContainer>
    );
  }

  const snapshot = await getStaffToolsSnapshot({ limit: 1, includeEconomy: true });

  return (
    <PageContainer>
      <PageHeader icon={<AreaIcon icon={Coins} />}
        title="Economy"
        description="Server-wide money totals across player accounts."
        actions={
          canRefreshSchema && (
            <form action={refreshStaffSchemaAction}>
              <Button type="submit" variant="outline">
                <RefreshCcw />
                Refresh schema
              </Button>
            </form>
          )
        }
        tabs={<StaffToolsNav current="economy" players={showPlayersLink} vehicles={showVehiclesLink} economy={true} />}
      />

      {!snapshot.configured && (
        <Card className="border-warning/30">
          <CardHeader>
            <CardTitle>Database config required</CardTitle>
          </CardHeader>
          <CardBody className="space-y-2 text-sm text-muted-foreground">
            <p>
              Set either <code>FIVEM_DB_URL</code> or split credentials with{" "}
              <code>FIVEM_DB_HOST</code>, <code>FIVEM_DB_PORT</code>, <code>FIVEM_DB_USER</code>,{" "}
              <code>FIVEM_DB_PASSWORD</code>, and <code>FIVEM_DB_NAME</code>.
            </p>
            <p>After saving env vars, restart the dev server and refresh this page.</p>
          </CardBody>
        </Card>
      )}

      {snapshot.connectionError && (
        <Card className="border-danger/30">
          <CardHeader>
            <CardTitle>Unable to connect to FiveM database</CardTitle>
          </CardHeader>
          <CardBody className="space-y-2 text-sm text-danger-ink">
            <p>{snapshot.connectionError}</p>
            <p className="text-muted-foreground">
              Confirm your database host/firewall credentials and that this machine can reach the
              MySQL server.
            </p>
          </CardBody>
        </Card>
      )}

      {snapshot.configured && !snapshot.connectionError && !snapshot.economy && (
        <Card className="border-warning/30">
          <CardHeader>
            <CardTitle>Economy data unavailable</CardTitle>
          </CardHeader>
          <CardBody className="text-sm text-muted-foreground">
            Could not detect usable money columns in your player table.
          </CardBody>
        </Card>
      )}

      {snapshot.configured && !snapshot.connectionError && snapshot.economy && (
        <>
          <StatStrip
            items={[
              { label: "Total cash", value: formatCurrency(snapshot.economy.totalCash) },
              { label: "Total bank", value: formatCurrency(snapshot.economy.totalBank) },
              { label: "Total known money", value: formatCurrency(snapshot.economy.totalKnownMoney) },
              { label: "Rows analyzed", value: snapshot.economy.rowsAnalyzed },
            ]}
          />

          <p className="text-xs text-muted-foreground">
            Source table: {snapshot.economy.tableName}
          </p>

          <Card>
            <CardHeader>
              <CardTitle>Other account totals</CardTitle>
            </CardHeader>
            <CardBody className="p-0">
              <div className="overflow-x-auto">
                <table className="aui-table">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(snapshot.economy.accountTotals).map(([account, amount]) => (
                      <tr key={account}>
                        <td className="font-mono text-foreground">{account}</td>
                        <td className="text-muted-foreground">
                          {formatCurrency(amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {Object.keys(snapshot.economy.accountTotals).length === 0 && (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  No additional account buckets detected.
                </p>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </PageContainer>
  );
}
