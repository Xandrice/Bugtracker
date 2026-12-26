import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
    variable: "--font-geist-sans",
    subsets: ["latin"],
});

const geistMono = Geist_Mono({
    variable: "--font-geist-mono",
    subsets: ["latin"],
});

import { TopNavbar } from "@/components/layout/TopNavbar";
import { LeftSidebar } from "@/components/layout/LeftSidebar";
import { GlobalSearchTrigger } from "@/components/layout/GlobalSearch";
import { AppShellProviders } from "@/components/layout/AppShellProviders";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { cookies } from "next/headers";
import { auth } from "@/../auth";
import { getSidebarData } from "@/lib/project-store";
import {
    canManageProjects,
    canViewLogs,
    canViewStaffEconomy,
    canViewStaffPlayers,
    canViewStaffVehicles,
    getPermissionContext,
} from "@/lib/permissions";
import { SITE_METADATA_DESCRIPTION, SITE_METADATA_TITLE } from "@/lib/site";

export const metadata: Metadata = {
    title: SITE_METADATA_TITLE,
    description: SITE_METADATA_DESCRIPTION,
};

export default async function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    const session = await auth();
    const permissionContext = await getPermissionContext(session?.user?.id);
    const [{ projects, myIssueCount }, cookieStore] = await Promise.all([getSidebarData(session?.user?.id), cookies()]);
    const showLogs = canViewLogs(permissionContext);
    const staffToolAccess = {
        players: canViewStaffPlayers(permissionContext),
        vehicles: canViewStaffVehicles(permissionContext),
        economy: canViewStaffEconomy(permissionContext),
    };

    return (
        <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full`}>
            <head>
                {/*
                  We ship our own dark mode, so ask Dark Reader / similar extensions
                  to leave the page alone. Without this they inject inline styles
                  into every SVG and trigger React hydration warnings.
                */}
                <meta name="darkreader-lock" />
                <meta name="color-scheme" content="light dark" />
            </head>
            <body
                suppressHydrationWarning
                className="antialiased h-full min-h-screen bg-background text-foreground overflow-hidden"
            >
                <ThemeProvider
                    attribute="class"
                    defaultTheme="system"
                    enableSystem
                    disableTransitionOnChange
                >
                    <AppShellProviders canCreate={!!session?.user?.id} projects={projects} initialCollapsed={cookieStore.get("sidebar")?.value === "collapsed"}>
                        <div className="flex h-dvh overflow-hidden">
                            <LeftSidebar
                                isLoggedIn={!!session?.user?.id}
                                canViewLogs={showLogs}
                                canManageProjects={canManageProjects(permissionContext)}
                                myIssueCount={myIssueCount}
                                staffToolAccess={staffToolAccess}
                            />
                            <div className="flex min-w-0 flex-1 flex-col">
                                <TopNavbar />
                                <main className="min-h-0 flex-1 overflow-y-auto bg-background">
                                    {children}
                                </main>
                            </div>
                            <GlobalSearchTrigger />
                        </div>
                    </AppShellProviders>
                </ThemeProvider>
            </body>
        </html>
    );
}
