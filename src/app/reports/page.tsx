import Link from "next/link";
import { Shield, Plus, Search } from "lucide-react";
import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { enumLabel } from "@/lib/enum-label";

type SubjectInfo = { name: string | null; image: string | null };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    return (
      <PageContainer>
        <PageHeader title="Mod log" />
        <p className="text-sm text-muted-foreground">Sign in to view the mod log.</p>
      </PageContainer>
    );
  }

  const q = ((await searchParams).q || "").trim();

  const where = q
    ? {
        OR: [
          { title: { contains: q, mode: "insensitive" as const } },
          { description: { contains: q, mode: "insensitive" as const } },
          { subjectName: { contains: q, mode: "insensitive" as const } },
          { accusedPlayer: { contains: q, mode: "insensitive" as const } },
          { reporterName: { contains: q, mode: "insensitive" as const } },
          { evidenceLinks: { contains: q, mode: "insensitive" as const } },
          { category: { contains: q, mode: "insensitive" as const } },
          { status: { contains: q, mode: "insensitive" as const } },
          { subjectDiscordId: { contains: q } },
        ],
      }
    : undefined;

  const reports = await (db as any).playerReport.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    include: { reporter: true, assignee: true },
  });

  // Resolve subject Discord IDs to linked accounts so we can show avatars/names.
  const discordIds: string[] = Array.from(
    new Set(
      (reports as Array<{ subjectDiscordId: string | null }>)
        .map((r) => r.subjectDiscordId)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  );
  const subjectsById = new Map<string, SubjectInfo>();
  if (discordIds.length > 0) {
    const accounts = await db.account.findMany({
      where: { provider: "discord", providerAccountId: { in: discordIds } },
      include: { user: true },
    });
    for (const account of accounts) {
      if (!account.user) continue;
      subjectsById.set(account.providerAccountId, {
        name: account.user.name,
        image: account.user.image,
      });
    }
  }

  return (
    <PageContainer>
      <PageHeader icon={<AreaIcon icon={Shield} />}
        title="Mod log"
        description="Track why a member talked to staff or had an interaction worth noting."
        actions={
          <ButtonLink
            href="/reports/new"
            variant="primary"
          >
            <Plus />
            New entry
          </ButtonLink>
        }
      />

      <form action="/reports" method="get" className="mb-3 flex items-center gap-2">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            defaultValue={q}
            placeholder="Search by Discord ID, name, summary, or details"
            className="h-8 pl-8 text-xs"
          />
        </div>
        <Button size="sm" variant="outline" type="submit">
          Search
        </Button>
        {q && (
          <ButtonLink
            href="/reports"
            variant="outline"
          >
            Clear
          </ButtonLink>
        )}
      </form>

      <div className="overflow-x-auto aui-card">
        <table className="aui-table">
          <thead>
            <tr>
              <th>Summary</th>
              <th>Member</th>
              <th>Category</th>
              <th>Status</th>
              <th>Handled by</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((report: any) => {
              const linked = report.subjectDiscordId
                ? subjectsById.get(report.subjectDiscordId)
                : undefined;
              const displayName =
                report.subjectName || linked?.name || report.accusedPlayer || null;
              return (
                <tr key={report.id}>
                  <td>
                    <Link href={`/reports/${report.id}`} className="font-medium hover:text-primary">
                      {report.title}
                    </Link>
                  </td>
                  <td>
                    {report.subjectDiscordId || displayName ? (
                      <div className="flex items-center gap-2">
                        <Avatar name={displayName} src={linked?.image} size="xs" />
                        <div className="leading-tight">
                          {displayName && (
                            <p className="text-xs font-medium text-foreground">{displayName}</p>
                          )}
                          {report.subjectDiscordId && (
                            <p className="font-mono text-xs text-muted-foreground">
                              {report.subjectDiscordId}
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td>{report.category}</td>
                  <td>
                    <Badge tone={report.status === "CLOSED" ? "success" : "warning"}>
                      {enumLabel(report.status)}
                    </Badge>
                  </td>
                  <td>
                    {report.assignee?.name || "Unassigned"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {reports.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            {q ? `No mod-log entries match "${q}".` : "No mod-log entries yet."}
          </p>
        )}
      </div>
    </PageContainer>
  );
}
