"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu as MenuIcon, PanelLeft } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Button } from "@/components/ui/Button";
import { ProjectIcon } from "@/components/projects/ProjectIcon";
import { SITE_NAME } from "@/lib/site";
import type { ProjectSummary } from "@/lib/projects";
import { useShell } from "./AppShellProviders";

type Crumb = { label: string; href?: string; mono?: boolean; project?: ProjectSummary };

/** Labels for path segments; `child` names the record behind an id segment. */
const AREAS: Record<string, { label: string; href?: string; child?: string }> = {
  issues: { label: "Issues", href: "/issues" },
  projects: { label: "Projects", href: "/projects", child: "Project" },
  roadmap: { label: "Roadmap", href: "/roadmap" },
  incidents: { label: "Incidents", href: "/incidents", child: "Incident" },
  reports: { label: "Mod log", href: "/reports", child: "Entry" },
  logs: { label: "Logs", href: "/logs" },
  notes: { label: "Playbooks", href: "/notes", child: "Playbook" },
  members: { label: "Members", href: "/members" },
  settings: { label: "Settings", href: "/settings" },
  "staff-tools": { label: "Staff tools", href: "/staff-tools" },
  players: { label: "Players", href: "/staff-tools/players", child: "Player" },
  vehicles: { label: "Vehicles", href: "/staff-tools/vehicles" },
  economy: { label: "Economy", href: "/staff-tools/economy" },
  compensation: { label: "Compensation", href: "/staff-tools/compensation", child: "Request" },
};
const PAGES: Record<string, string> = {
  dashboard: "Dashboard", backlog: "Backlog", list: "List", new: "New", edit: "Edit", me: "My issues", templates: "Templates", catalog: "Event catalog",
};

function crumbsFor(pathname: string, projects: ProjectSummary[]): Crumb[] {
  if (pathname === "/") return [{ label: "Home" }];
  if (pathname === "/boards/main") return [{ label: "Issues", href: "/issues" }, { label: "Board" }];
  if (pathname === "/boards/triage") return [{ label: "Issues", href: "/issues" }, { label: "Triage" }];
  const segments = pathname.split("/").filter(Boolean);
  let area: (typeof AREAS)[string] | undefined;
  return segments.map((segment, index): Crumb => {
    const last = index === segments.length - 1;
    // Under staff tools the second segment is an area of its own.
    const nested = index === 0 || (index === 1 && segments[0] === "staff-tools");
    if (nested && AREAS[segment]) {
      area = AREAS[segment];
      return { label: area.label, href: last ? undefined : area.href };
    }
    if (PAGES[segment]) return { label: PAGES[segment] };
    if (segments[0] === "issues") return { label: segment, mono: true };
    const project = segments[0] === "projects" ? projects.find((item) => item.slug === segment) : undefined;
    if (project) return { label: project.name, project, href: last ? undefined : `/projects/${project.slug}` };
    return { label: area?.child ?? "Details", href: last ? undefined : `/${segments.slice(0, index + 1).join("/")}` };
  });
}

export function Breadcrumbs() {
  const pathname = usePathname();
  const { projects, collapsed, setCollapsed, setDrawerOpen } = useShell();
  const crumbs = crumbsFor(pathname, projects);
  // A phone has room for the last two levels.
  const hiddenOnPhones = Math.max(0, crumbs.length - 2);

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Button type="button" variant="ghost" size="icon" aria-label="Open menu" className="-ml-1.5 md:hidden" onClick={() => setDrawerOpen(true)}>
        <MenuIcon />
      </Button>
      {collapsed && (
        <Button type="button" variant="ghost" size="icon" aria-label="Show sidebar" title="Show sidebar" className="-ml-1.5 hidden md:inline-flex" onClick={() => setCollapsed(false)}>
          <PanelLeft />
        </Button>
      )}
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
          <li className="hidden shrink-0 sm:block">
            <Link href="/" className="rounded-sm hover:text-foreground focus-ring">{SITE_NAME}</Link>
          </li>
          {crumbs.map((crumb, index) => {
            const last = index === crumbs.length - 1;
            const content = (
              <>
                {crumb.project && <ProjectIcon project={crumb.project} />}
                <span className={crumb.mono ? "truncate font-mono text-xs" : "truncate"}>{crumb.label}</span>
              </>
            );
            return (
              <Fragment key={index}>
                <li aria-hidden="true" className={cn("text-border-strong", index <= hiddenOnPhones && "hidden sm:block")}>/</li>
                <li className={cn("min-w-0", index < hiddenOnPhones && "hidden sm:block")}>
                  {crumb.href ? (
                    <Link href={crumb.href} className="flex min-w-0 items-center gap-1.5 rounded-sm hover:text-foreground focus-ring">{content}</Link>
                  ) : (
                    <span aria-current={last ? "page" : undefined} className={`flex min-w-0 items-center gap-1.5 ${last ? "font-medium text-foreground" : ""}`}>{content}</span>
                  )}
                </li>
              </Fragment>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
