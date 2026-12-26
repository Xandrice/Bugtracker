import { Settings, LogOut } from "lucide-react";
import { auth } from "@/../auth";
import { SignInButton } from "@/components/auth/SignInButton";
import { db } from "@/lib/db";
import { Avatar } from "@/components/ui/Avatar";
import { Menu, MenuLabel, MenuLink, MenuSeparator } from "@/components/ui/Menu";
import { ThemeToggle } from "./ThemeToggle";
import { Breadcrumbs } from "./Breadcrumbs";
import { NotificationBell } from "./NotificationBell";
import { SearchTriggerButton } from "./SearchTriggerButton";

async function getUnreadCount(userId: string | undefined) {
    if (!userId) return 0;
    try {
        return await (db as any).notification.count({
            where: { userId, readAt: null },
        });
    } catch {
        return 0;
    }
}

export async function TopNavbar() {
    const session = await auth();
    const unread = await getUnreadCount(session?.user?.id);

    return (
        <header className="relative z-40 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-3 sm:px-4">
            <Breadcrumbs />

            <div className="flex shrink-0 items-center gap-1">
                <SearchTriggerButton />
                <ThemeToggle />
                {session?.user?.id && <NotificationBell unread={unread} />}
                {session?.user ? (
                    <Menu
                        label="Account"
                        triggerClassName="ml-1 flex rounded-full focus-ring"
                        trigger={<Avatar name={session.user.name} src={session.user.image} />}
                    >
                        <MenuLabel>{session.user.name || "Signed in"}</MenuLabel>
                        <MenuLink href="/settings">
                            <Settings />
                            Settings
                        </MenuLink>
                        <MenuSeparator />
                        <MenuLink href="/api/auth/signout?callbackUrl=/" prefetch={false}>
                            <LogOut />
                            Sign out
                        </MenuLink>
                    </Menu>
                ) : (
                    <SignInButton callbackUrl="/issues" />
                )}
            </div>
        </header>
    );
}
