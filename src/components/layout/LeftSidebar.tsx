"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  Banknote,
  BarChart3,
  CalendarDays,
  Car,
  Coins,
  FileText,
  FolderKanban,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  List,
  ListFilter,
  ListTodo,
  Logs,
  PanelLeft,
  Plus,
  Search,
  Settings2,
  Shield,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button, ButtonLink, buttonClass } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { cn } from "@/components/ui/cn";
import { QuickCreateTrigger } from "@/components/issues/QuickCreateIssue";
import { ProjectDialogButton } from "@/components/projects/ProjectDialog";
import { ProjectIcon } from "@/components/projects/ProjectIcon";
import { SITE_NAME } from "@/lib/site";
import { useShell } from "./AppShellProviders";
import { openGlobalSearch } from "./SearchTriggerButton";

type StaffToolAccess = {
  players: boolean;
  vehicles: boolean;
  economy: boolean;
};

type SidebarProps = {
  isLoggedIn: boolean;
  canViewLogs?: boolean;
  canManageProjects?: boolean;
  /** Unfinished issues assigned to this person. */
  myIssueCount?: number;
  staffToolAccess?: StaffToolAccess;
};

type Item = { name: string; href: string; icon: LucideIcon; count?: number };

const rowClass = (active: boolean) =>
  cn(
    "flex h-7 items-center gap-2.5 rounded-md px-2 text-[13px] font-medium transition-colors focus-ring",
    active ? "bg-foreground/9 text-foreground" : "text-foreground/75 hover:bg-foreground/5 hover:text-foreground"
  );

const Count = ({ value }: { value?: number }) =>
  value ? <span className="ml-auto text-xs font-normal tabular-nums text-muted-foreground">{value}</span> : null;

function NavItem({ item, active }: { item: Item; active: boolean }) {
  return (
    <Link href={item.href} aria-current={active ? "page" : undefined} className={rowClass(active)}>
      <item.icon aria-hidden="true" className={cn("h-4 w-4 shrink-0", active ? "text-foreground" : "text-muted-foreground")} />
      <span className="truncate">{item.name}</span>
      <Count value={item.count} />
    </Link>
  );
}

function Group({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-px">
      <div className="flex h-7 items-center justify-between pl-2 pr-0.5">
        <h2 className="text-[11px] font-medium uppercase tracking-[0.05em] text-subtle-foreground">{title}</h2>
        {action}
      </div>
      {children}
    </div>
  );
}

/** One area of issues, with its views nested underneath while it is open. */
function IssueArea({ name, href, icon, count, open, activeHref, views }: {
  name: string;
  href: string;
  icon: ReactNode;
  count?: number;
  open: boolean;
  activeHref: string | undefined;
  views: Item[];
}) {
  return (
    <div>
      <Link href={href} className={cn(rowClass(open), open && "bg-foreground/5")}>
        {icon}
        <span className="truncate">{name}</span>
        <Count value={count} />
      </Link>
      {open && (
        <div className="ml-[15px] mt-px space-y-px border-l border-border pl-2">
          {views.map((view) => <NavItem key={view.href} item={view} active={view.href === activeHref} />)}
        </div>
      )}
    </div>
  );
}

function SidebarContent({
  isLoggedIn,
  canViewLogs = false,
  canManageProjects = false,
  myIssueCount = 0,
  staffToolAccess = { players: false, vehicles: false, economy: false },
  headerAction,
}: SidebarProps & { headerAction: ReactNode }) {
  const pathname = usePathname();
  const { projects } = useShell();

  const top: Item[] = [
    { name: "Home", href: "/", icon: LayoutDashboard },
    ...(isLoggedIn
      ? [
          { name: "My issues", href: "/issues/me", icon: Inbox, count: myIssueCount },
          { name: "Triage", href: "/boards/triage", icon: ListFilter },
          { name: "Roadmap", href: "/roadmap", icon: CalendarDays },
        ]
      : []),
  ];
  const allViews: Item[] = [
    ...(isLoggedIn ? [{ name: "Board", href: "/boards/main", icon: KanbanSquare }] : []),
    { name: "List", href: "/issues", icon: List },
    { name: "Backlog", href: "/issues/backlog", icon: Archive },
  ];
  const projectViews = (slug: string): Item[] => [
    { name: "Board", href: `/projects/${slug}`, icon: KanbanSquare },
    { name: "List", href: `/projects/${slug}/list`, icon: List },
    { name: "Backlog", href: `/projects/${slug}/backlog`, icon: Archive },
  ];
  const { players, vehicles, economy } = staffToolAccess;
  const staffTools: Item[] = [
    ...(players || vehicles || economy ? [{ name: "Dashboard", href: "/staff-tools/dashboard", icon: BarChart3 }] : []),
    ...(players ? [{ name: "Players", href: "/staff-tools/players", icon: Users }] : []),
    ...(vehicles ? [{ name: "Vehicles", href: "/staff-tools/vehicles", icon: Car }] : []),
    ...(economy ? [{ name: "Economy", href: "/staff-tools/economy", icon: Coins }] : []),
    ...(players || economy ? [{ name: "Compensation", href: "/staff-tools/compensation", icon: Banknote }] : []),
  ];
  const groups: { title: string; items: Item[] }[] = isLoggedIn
    ? [
        {
          title: "Operations",
          items: [
            { name: "Incidents", href: "/incidents", icon: AlertTriangle },
            { name: "Mod log", href: "/reports", icon: Shield },
            ...(canViewLogs ? [{ name: "Logs", href: "/logs", icon: Logs }] : []),
          ],
        },
        ...(staffTools.length ? [{ title: "Staff tools", items: staffTools }] : []),
        {
          title: "Team",
          items: [
            { name: "Playbooks", href: "/notes", icon: FileText },
            { name: "Members", href: "/members", icon: Users },
          ],
        },
      ]
    : [];
  const settings: Item = { name: "Settings", href: "/settings", icon: Settings2 };

  // The longest matching href wins, so /issues/backlog does not also light up "List".
  const activeHref = [...top, ...allViews, ...projects.flatMap((project) => projectViews(project.slug)), ...groups.flatMap((group) => group.items), settings]
    .map((item) => item.href)
    .filter((href) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <>
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 pl-3 pr-2">
        <Link href="/" className="flex min-w-0 items-center gap-2 rounded-md focus-ring">
          <span aria-hidden="true" className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Shield className="h-3.5 w-3.5" />
          </span>
          <span className="truncate text-[13px] font-semibold text-foreground">{SITE_NAME}</span>
        </Link>
        {headerAction}
      </div>

      <nav aria-label="Main" className="flex-1 space-y-4 overflow-y-auto px-2 pb-3">
        <div className="space-y-px">
          {isLoggedIn ? (
            <QuickCreateTrigger className={buttonClass({ variant: "secondary", className: "mb-2 mt-1 w-full" })} />
          ) : (
            <ButtonLink href="/issues/new" variant="secondary" className="mb-2 mt-1 w-full">
              <Plus />
              New issue
            </ButtonLink>
          )}
          <button type="button" onClick={openGlobalSearch} className={cn(rowClass(false), "w-full cursor-pointer")}>
            <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
            Search
            <Kbd className="ml-auto">Ctrl K</Kbd>
          </button>
          {top.map((item) => <NavItem key={item.href} item={item} active={item.href === activeHref} />)}
        </div>

        <Group
          title={isLoggedIn ? "Projects" : "Issues"}
          action={isLoggedIn && canManageProjects && (
            <ProjectDialogButton label="New project" className={buttonClass({ variant: "ghost", size: "icon-xs", className: "h-6 w-6" })}>
              <Plus />
            </ProjectDialogButton>
          )}
        >
          <IssueArea
            name="All issues"
            href={isLoggedIn ? "/boards/main" : "/issues"}
            icon={<ListTodo aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />}
            open={allViews.some((view) => view.href === activeHref)}
            activeHref={activeHref}
            views={allViews}
          />
          {projects.map((project) => (
            <IssueArea
              key={project.id}
              name={project.name}
              href={`/projects/${project.slug}`}
              icon={<ProjectIcon project={project} className="-mx-0.5" />}
              count={project.openCount}
              open={!!activeHref && projectViews(project.slug).some((view) => view.href === activeHref)}
              activeHref={activeHref}
              views={projectViews(project.slug)}
            />
          ))}
          {isLoggedIn && <NavItem item={{ name: "Manage projects", href: "/projects", icon: FolderKanban }} active={pathname === "/projects"} />}
        </Group>

        {groups.map((group) => (
          <Group key={group.title} title={group.title}>
            {group.items.map((item) => <NavItem key={item.href} item={item} active={item.href === activeHref} />)}
          </Group>
        ))}
      </nav>

      {isLoggedIn && (
        <div className="border-t border-border p-2">
          <NavItem item={settings} active={activeHref === settings.href} />
        </div>
      )}
    </>
  );
}

function Drawer(props: SidebarProps) {
  const { setDrawerOpen } = useShell();
  const ref = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();
  const openedAt = useRef(pathname);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // The drawer is for small screens only; a widened window already shows the sidebar.
    const wide = window.matchMedia("(min-width: 768px)");
    const onWide = () => wide.matches && setDrawerOpen(false);
    wide.addEventListener("change", onWide);
    return () => {
      wide.removeEventListener("change", onWide);
      dialog?.close();
    };
  }, [setDrawerOpen]);

  useEffect(() => {
    if (pathname !== openedAt.current) setDrawerOpen(false);
  }, [pathname, setDrawerOpen]);

  return (
    <dialog
      ref={ref}
      aria-label="Menu"
      className="aui-drawer"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        setDrawerOpen(false);
      }}
      onMouseDown={(event) => event.target === event.currentTarget && setDrawerOpen(false)}
    >
      <div className="flex h-full flex-col">
        <SidebarContent
          {...props}
          headerAction={
            <Button type="button" variant="ghost" size="icon" aria-label="Close menu" onClick={() => setDrawerOpen(false)}>
              <X />
            </Button>
          }
        />
      </div>
    </dialog>
  );
}

export function LeftSidebar(props: SidebarProps) {
  const { collapsed, setCollapsed, drawerOpen } = useShell();

  return (
    <>
      {!collapsed && (
        <aside className="hidden h-full w-56 shrink-0 flex-col overflow-hidden border-r border-border bg-sidebar md:flex">
          <SidebarContent
            {...props}
            headerAction={
              <Button type="button" variant="ghost" size="icon-xs" aria-label="Hide sidebar" title="Hide sidebar" onClick={() => setCollapsed(true)}>
                <PanelLeft />
              </Button>
            }
          />
        </aside>
      )}
      {drawerOpen && <Drawer {...props} />}
    </>
  );
}
