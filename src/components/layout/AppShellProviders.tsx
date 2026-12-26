"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { QuickCreateProvider } from "@/components/issues/QuickCreateIssue";
import type { ProjectSummary } from "@/lib/projects";

export type SidebarProject = ProjectSummary & { openCount: number };

type Shell = {
    projects: SidebarProject[];
    /** Hidden on wide screens. Remembered in a cookie, so the server renders it right first time. */
    collapsed: boolean;
    setCollapsed: (collapsed: boolean) => void;
    /** The drawer on small screens. */
    drawerOpen: boolean;
    setDrawerOpen: (open: boolean) => void;
};

const ShellContext = createContext<Shell | null>(null);

export function useShell() {
    const shell = useContext(ShellContext);
    if (!shell) throw new Error("useShell must be used inside AppShellProviders");
    return shell;
}

export function AppShellProviders({
    children,
    canCreate,
    projects,
    initialCollapsed,
}: {
    children: ReactNode;
    canCreate: boolean;
    projects: SidebarProject[];
    initialCollapsed: boolean;
}) {
    const [collapsed, setCollapsedState] = useState(initialCollapsed);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const setCollapsed = (next: boolean) => {
        setCollapsedState(next);
        document.cookie = `sidebar=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
    };

    return (
        <ShellContext.Provider value={{ projects, collapsed, setCollapsed, drawerOpen, setDrawerOpen }}>
            <QuickCreateProvider enabled={canCreate} projects={projects}>{children}</QuickCreateProvider>
        </ShellContext.Provider>
    );
}
