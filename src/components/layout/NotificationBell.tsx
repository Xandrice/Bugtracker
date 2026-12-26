"use client";

import { Bell, Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getMyNotifications, markAllNotificationsRead, markNotificationRead } from "@/app/actions";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Section";
import { cn } from "@/components/ui/cn";

type NotificationItem = {
    id: string;
    type: string;
    title: string;
    body: string | null;
    link: string | null;
    readAt: string | null;
    createdAt: string;
};

function formatRelative(iso: string) {
    const date = new Date(iso);
    const diff = Date.now() - date.getTime();
    const minutes = Math.round(diff / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.round(hours / 24);
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString();
}

export function NotificationBell({ unread: initialUnread }: { unread: number }) {
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState<NotificationItem[] | null>(null);
    const [unread, setUnread] = useState(initialUnread);
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const wrapperRef = useRef<HTMLDivElement>(null);

    const load = () => {
        setLoading(true);
        setFailed(false);
        getMyNotifications()
            .then((data) => {
                setItems(
                    data.map((n: any) => ({
                        ...n,
                        readAt: n.readAt ? new Date(n.readAt).toISOString() : null,
                        createdAt: new Date(n.createdAt).toISOString(),
                    }))
                );
            })
            .catch(() => setFailed(true))
            .finally(() => setLoading(false));
    };

    useEffect(() => {
        if (!open) return;
        const onClick = (e: MouseEvent) => {
            if (!wrapperRef.current) return;
            if (!wrapperRef.current.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(false);
        };
        document.addEventListener("mousedown", onClick);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onClick);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    useEffect(() => {
        if (!open || items !== null) return;
        load();
    }, [open, items]);

    const handleMarkAll = async () => {
        await markAllNotificationsRead();
        setUnread(0);
        setItems((prev) =>
            prev?.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() })) ?? prev
        );
    };

    const handleClickItem = async (item: NotificationItem) => {
        if (!item.readAt) {
            await markNotificationRead(item.id);
            setUnread((u) => Math.max(0, u - 1));
            setItems(
                (prev) =>
                    prev?.map((n) =>
                        n.id === item.id ? { ...n, readAt: new Date().toISOString() } : n
                    ) ?? prev
            );
        }
        setOpen(false);
    };

    return (
        <div ref={wrapperRef} className="relative">
            <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setOpen((v) => !v)}
                className="relative"
                aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
                aria-expanded={open}
            >
                <Bell />
                {unread > 0 && (
                    <span className="absolute right-0 top-0 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none tabular-nums text-primary-foreground">
                        {unread > 99 ? "99+" : unread}
                    </span>
                )}
            </Button>

            {open && (
                <div className="absolute right-0 mt-1.5 w-88 max-w-[calc(100vw-2rem)] overflow-hidden aui-popover">
                    <div className="flex h-11 items-center justify-between border-b border-border pl-3.5 pr-2">
                        <span className="text-[13px] font-semibold text-foreground">Notifications</span>
                        {unread > 0 && (
                            <Button type="button" variant="ghost" size="xs" onClick={handleMarkAll}>
                                <Check />
                                Mark all read
                            </Button>
                        )}
                    </div>
                    <div className="max-h-96 overflow-y-auto">
                        {loading ? (
                            <div role="status" aria-label="Loading notifications" className="space-y-3 p-3.5">
                                {[0, 1, 2].map((row) => (
                                    <div key={row} className="space-y-1.5">
                                        <div className="aui-skeleton h-3 w-3/5" />
                                        <div className="aui-skeleton h-3 w-4/5" />
                                    </div>
                                ))}
                            </div>
                        ) : failed ? (
                            <EmptyState
                                title="Notifications didn’t load"
                                action={<Button type="button" size="xs" onClick={load}>Try again</Button>}
                            />
                        ) : !items || items.length === 0 ? (
                            <EmptyState title="Nothing new" description="Mentions, assignments and updates to issues you watch show up here." />
                        ) : (
                            items.map((item) => {
                                const content = (
                                    <div
                                        className={cn(
                                            "flex w-full items-start gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-foreground/5"
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                                                !item.readAt ? "bg-primary" : "bg-transparent"
                                            )}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-[13px] font-medium text-foreground">
                                                {item.title}
                                            </div>
                                            {item.body && (
                                                <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                                                    {item.body}
                                                </div>
                                            )}
                                            <div className="mt-1 text-xs text-subtle-foreground">
                                                {formatRelative(item.createdAt)}
                                            </div>
                                        </div>
                                        {item.link && (
                                            <ChevronRight className="mt-1 h-3 w-3 shrink-0 text-subtle-foreground" />
                                        )}
                                    </div>
                                );

                                if (item.link) {
                                    return (
                                        <Link
                                            key={item.id}
                                            href={item.link}
                                            onClick={() => handleClickItem(item)}
                                            className="block border-b border-border last:border-b-0"
                                        >
                                            {content}
                                        </Link>
                                    );
                                }
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => handleClickItem(item)}
                                        className="block w-full border-b border-border last:border-b-0"
                                    >
                                        {content}
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
