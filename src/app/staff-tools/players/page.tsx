import Link from "next/link";
import { redirect } from "next/navigation";
import { Users, ChevronRight, RefreshCcw } from "lucide-react";
import { auth } from "@/../auth";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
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

function boolLabel(value: boolean | null, trueLabel: string, falseLabel: string) {
  if (value === true) return trueLabel;
  if (value === false) return falseLabel;
  return "N/A";
}

export default async function StaffPlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ playerQ?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect(discordSignInUrl("/staff-tools/players"));
  }

  const permissions = await getPermissionContext(session.user.id);
  const canRefreshSchema = canRefreshStaffSchema(permissions);
  const showVehiclesLink = canViewStaffVehicles(permissions);
  const showEconomyLink = canViewStaffEconomy(permissions);
  const denied = requirePermission(
    canViewStaffPlayers(permissions),
    "You do not have permission to access player staff tools."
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

  const params = await searchParams;
  const playerQ = (params.playerQ || "").trim();

  const snapshot = await getStaffToolsSnapshot({
    playerSearch: playerQ,
    limit: 60,
  });

  return (
    <PageContainer maxWidth="1200px">
      <PageHeader icon={<AreaIcon icon={Users} />}
        title="Players"
        description="Search by character name, citizenid, Discord, license, or Steam, then open a profile."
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
        tabs={<StaffToolsNav current="players" players={true} vehicles={showVehiclesLink} economy={showEconomyLink} />}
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
            <CardTitle>Unable to load players from FiveM database</CardTitle>
          </CardHeader>
          <CardBody className="space-y-2 text-sm text-danger-ink">
            <p>{snapshot.connectionError}</p>
            <p className="text-muted-foreground">
              Check the database error above. Connection errors may require checking host,
              firewall, or credentials; query errors may require checking schema compatibility.
            </p>
          </CardBody>
        </Card>
      )}

      {snapshot.configured && !snapshot.connectionError && (
        <>
          <StatStrip
            items={[
              { label: "Players tracked", value: snapshot.stats.totalPlayers ?? "N/A" },
              { label: "Banned players", value: snapshot.stats.bannedPlayers ?? "N/A" },
            ]}
          />

          <Card>
            <CardHeader className="flex-wrap">
              <CardTitle>Players</CardTitle>
              <form className="flex items-center gap-2" action="/staff-tools/players" method="get">
                <Input
                  name="playerQ"
                  defaultValue={playerQ}
                  placeholder="Name, citizenid, Discord, license, or Steam"
                  className="h-8 w-64"
                />
                <Button size="sm" variant="outline" type="submit">
                  Search
                </Button>
                {playerQ && (
                  <ButtonLink
                    href="/staff-tools/players"
                    variant="outline"
                  >
                    Clear
                  </ButtonLink>
                )}
              </form>
            </CardHeader>
            <CardBody className="p-0">
              <div className="overflow-x-auto">
                <table className="aui-table">
                  <thead>
                    <tr>
                      <th>Player</th>
                      <th>Character name</th>
                      <th>Citizen ID</th>
                      <th>Job</th>
                      <th>Status</th>
                      <th className="text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.players.map((player) => (
                      <tr
                        key={player.identifier}
                      >
                        <td>
                          <Link
                            href={`/staff-tools/players/${encodeURIComponent(player.identifier)}`}
                            className="font-medium text-foreground hover:text-primary"
                          >
                            {player.displayName}
                          </Link>
                        </td>
                        <td className="text-foreground">
                          {player.characterName || (
                            <span className="text-xs text-muted-foreground">Unknown character</span>
                          )}
                        </td>
                        <td className="font-mono text-muted-foreground">
                          {player.identifier}
                        </td>
                        <td className="text-muted-foreground">
                          {player.jobLabel || "Unemployed"}
                        </td>
                        <td>
                          {player.banned != null ? (
                            <Badge tone={player.banned ? "danger" : "neutral"}>
                              {boolLabel(player.banned, "Banned", "Active")}
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="text-right">
                          <ButtonLink
                            href={`/staff-tools/players/${encodeURIComponent(player.identifier)}`}
                            variant="outline" size="xs"
                          >
                            View profile
                            <ChevronRight />
                          </ButtonLink>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {snapshot.players.length === 0 && (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  No players found for your current search.
                </p>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </PageContainer>
  );
}
