import { redirect } from "next/navigation";
import { BarChart3, CameraIcon, RefreshCcw } from "lucide-react";
import { auth } from "@/../auth";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import {
  canAccessAnyStaffTool,
  canRefreshStaffSchema,
  canViewStaffEconomy,
  canViewStaffPlayers,
  canViewStaffVehicles,
  getPermissionContext,
  requirePermission,
} from "@/lib/permissions";
import { getDashboardMetrics } from "@/lib/fivem-db";
import { getLatestSnapshotTime, getMetricHistory } from "@/lib/staff-snapshots";
import { listRecentStaffAuditEvents } from "@/lib/staff-audit";
import { StaffAuditList } from "@/components/staff/StaffAuditList";
import { HorizontalBarPanel, TrendPanel, VerticalBarPanel } from "@/components/staff/charts/Charts";
import { captureSnapshotAction, refreshStaffSchemaAction } from "../actions";
import { ShareBar } from "@/components/staff/charts/ShareBar";
import { StaffToolsNav } from "@/components/staff/StaffToolsNav";
import { StatStrip } from "@/components/ui/StatStrip";

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
    notation: value >= 1_000_000 ? "compact" : "standard",
  }).format(value);
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="border-b-0 pb-0">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardBody>{children}</CardBody>
    </Card>
  );
}

export default async function StaffDashboardPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/api/auth/signin?callbackUrl=/staff-tools/dashboard");
  }

  const permissions = await getPermissionContext(session.user.id);
  const denied = requirePermission(
    canAccessAnyStaffTool(permissions),
    "You do not have permission to access staff tools."
  );
  if (denied) {
    return (
      <PageContainer>
        <PageHeader
          title="Staff dashboard"
          description="Access is limited to staff roles."
        />
        <Card className="border-danger/30">
          <CardBody className="text-sm text-danger-ink">{denied.error}</CardBody>
        </Card>
      </PageContainer>
    );
  }

  const canRefreshSchema = canRefreshStaffSchema(permissions);
  const showPlayersLink = canViewStaffPlayers(permissions);
  const showVehiclesLink = canViewStaffVehicles(permissions);
  const showEconomyLink = canViewStaffEconomy(permissions);

  const [metrics, history, lastSnapshot, recentWrites] = await Promise.all([
    getDashboardMetrics({ players: showPlayersLink, economy: showEconomyLink, vehicles: showVehiclesLink }),
    showEconomyLink && showPlayersLink ? getMetricHistory(30) : Promise.resolve([]),
    getLatestSnapshotTime(),
    listRecentStaffAuditEvents(15, { players: showPlayersLink, vehicles: showVehiclesLink }).catch(() => null),
  ]);

  const cashVsBank = [
    { name: "Cash", value: Math.round(metrics.economy.totalCash) },
    { name: "Bank", value: Math.round(metrics.economy.totalBank) },
    ...(metrics.economy.totalCrypto > 0
      ? [{ name: "Crypto", value: Math.round(metrics.economy.totalCrypto) }]
      : []),
  ];

  const dutySplit = [
    { name: "On duty", value: metrics.jobs.onDuty },
    { name: "Off duty", value: metrics.jobs.offDuty },
  ];

  const vehicleStatus = [
    { name: "Stored", value: metrics.vehicles.stored },
    { name: "Out", value: metrics.vehicles.outside },
    { name: "Impounded", value: metrics.vehicles.impounded },
  ];

  const topPlayers = metrics.economy.topPlayers.map((player) => ({
    name: player.name,
    count: Math.round(player.total),
  }));

  const trend = history.map((point) => ({
    date: new Date(point.capturedAt).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    totalMoney: Math.round(point.totalMoney),
    totalPlayers: point.totalPlayers,
  }));

  return (
    <PageContainer maxWidth="1400px">
      <PageHeader icon={<AreaIcon icon={BarChart3} />}
        title="Dashboard"
        description="Player, economy, job and vehicle figures from the game database."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {showEconomyLink && showPlayersLink && <form action={captureSnapshotAction}>
              <Button type="submit" variant="outline" size="sm">
                <CameraIcon />
                Capture snapshot
              </Button>
            </form>}
            {canRefreshSchema && (
              <form action={refreshStaffSchemaAction}>
                <Button type="submit" variant="outline" size="sm">
                  <RefreshCcw />
                  Refresh schema
                </Button>
              </form>
            )}
          </div>
        }
        tabs={<StaffToolsNav current="dashboard" players={showPlayersLink} vehicles={showVehiclesLink} economy={showEconomyLink} />}
      />

      {!metrics.configured && (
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
          </CardBody>
        </Card>
      )}

      {metrics.connectionError && (
        <Card className="border-danger/30">
          <CardHeader>
            <CardTitle>Unable to connect to FiveM database</CardTitle>
          </CardHeader>
          <CardBody className="text-sm text-danger-ink">{metrics.connectionError}</CardBody>
        </Card>
      )}

      {metrics.configured && !metrics.connectionError && (
        <>
          <StatStrip
            items={[
              ...(showPlayersLink
                ? [
                    {
                      label: "Players",
                      value: formatNumber(metrics.players.total),
                      note: `${formatNumber(metrics.players.activeLast7d)} active this week`,
                    },
                    {
                      label: "On duty",
                      value: formatNumber(metrics.jobs.onDuty),
                      note: `${formatNumber(metrics.players.jailed)} jailed, ${formatNumber(metrics.players.dead)} dead`,
                    },
                  ]
                : []),
              ...(showEconomyLink
                ? [
                    {
                      label: "Total money",
                      value: formatCurrency(metrics.economy.total),
                      note: `${formatCurrency(metrics.economy.totalBank)} banked`,
                    },
                  ]
                : []),
              ...(showVehiclesLink
                ? [
                    {
                      label: "Vehicles",
                      value: formatNumber(metrics.vehicles.total),
                      note: `${formatNumber(metrics.vehicles.impounded)} impounded`,
                    },
                  ]
                : []),
            ]}
          />

          {trend.length >= 2 && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <ChartCard title="Total money, last 30 days">
                <TrendPanel data={trend} xKey="date" dataKey="totalMoney" valueLabel="Total money" unit="currency" />
              </ChartCard>
              <ChartCard title="Players, last 30 days">
                <TrendPanel data={trend} xKey="date" dataKey="totalPlayers" valueLabel="Players" />
              </ChartCard>
            </div>
          )}

          {showEconomyLink && <>
            <h2 className="pt-3 text-sm font-semibold text-foreground">Economy</h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <ChartCard title="How money is spread across players">
              <VerticalBarPanel data={metrics.economy.distribution} xKey="bucket" valueLabel="Players" />
            </ChartCard>
            <ChartCard title="Where the money is held">
              <ShareBar data={cashVsBank} format={formatCurrency} />
            </ChartCard>
            <ChartCard title="Wealthiest players">
              <HorizontalBarPanel data={topPlayers} valueLabel="Total" unit="currency" />
            </ChartCard>
          </div>
</>}

          {showPlayersLink && <>
            <h2 className="pt-3 text-sm font-semibold text-foreground">Jobs and gangs</h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <ChartCard title="Players per job">
              <HorizontalBarPanel data={metrics.jobs.byJob} valueLabel="Players" />
            </ChartCard>
            <ChartCard title="On and off duty">
              <ShareBar data={dutySplit} format={formatNumber} />
            </ChartCard>
            <ChartCard title="Largest gangs">
              <HorizontalBarPanel data={metrics.jobs.topGangs} valueLabel="Members" emptyLabel="No gang members" />
            </ChartCard>
          </div>
</>}

          {showVehiclesLink && <>
            <h2 className="pt-3 text-sm font-semibold text-foreground">Vehicles</h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <ChartCard title="Vehicles per garage">
              <HorizontalBarPanel data={metrics.vehicles.byGarage} valueLabel="Vehicles" />
            </ChartCard>
            <ChartCard title="Most owned models">
              <HorizontalBarPanel data={metrics.vehicles.topModels} valueLabel="Owned" />
            </ChartCard>
            <ChartCard title="Where vehicles are">
              <ShareBar data={vehicleStatus} format={formatNumber} />
            </ChartCard>
          </div>
</>}

          <p className="pt-2 text-xs text-muted-foreground">
            Metrics generated {new Date(metrics.generatedAt).toLocaleString()}
            {lastSnapshot
              ? ` · last history snapshot ${new Date(lastSnapshot).toLocaleString()}`
              : " · no history snapshots captured yet"}
          </p>
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            Recent staff writes
          </CardTitle>
        </CardHeader>
        <CardBody>
          <StaffAuditList
            events={recentWrites || []}
            error={recentWrites === null ? "Could not load staff writes. Please refresh to retry." : undefined}
            showTarget
            emptyLabel="No dashboard ban, whitelist, or garage/storage writes yet."
          />
        </CardBody>
      </Card>
    </PageContainer>
  );
}
