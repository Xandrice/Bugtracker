import { FileText, Plus, Search, Folder, Files, ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import { auth } from "@/../auth";
import Link from "next/link";
import {
    NOTE_THREAD_CATEGORIES,
    getNoteThreadCategoryLabel,
    normalizeNoteThreadCategory,
} from "@/lib/note-categories";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/Section";
import { cn } from "@/components/ui/cn";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

type NotesPageProps = {
    searchParams: Promise<{ category?: string; q?: string }>;
};

export default async function NotesPage({ searchParams }: NotesPageProps) {
    const session = await auth();
    const params = await searchParams;
    const searchQuery = params?.q?.trim() || "";
    const activeCategory = params?.category
        ? normalizeNoteThreadCategory(params.category)
        : null;

    const threads = await db.note.findMany({
        where: {
            issueId: null,
            isThread: true,
            parentId: null,
            ...(searchQuery
                ? {
                      OR: [
                          { title: { contains: searchQuery, mode: "insensitive" } },
                          { content: { contains: searchQuery, mode: "insensitive" } },
                      ],
                  }
                : {}),
        },
        include: {
            author: true,
            _count: { select: { replies: true } },
            replies: {
                select: { createdAt: true },
                orderBy: { createdAt: "desc" },
                take: 1,
            },
        },
        orderBy: { updatedAt: "desc" },
    });
    const folderCounts = threads.reduce<Record<string, number>>((acc, thread) => {
        const key = normalizeNoteThreadCategory(thread.category);
        acc[key] = (acc[key] || 0) + 1;
        return acc;
    }, {});

    const filteredThreads = activeCategory
        ? threads.filter((t) => normalizeNoteThreadCategory(t.category) === activeCategory)
        : threads;

    const groupedThreads = NOTE_THREAD_CATEGORIES.map((category) => ({
        ...category,
        threads: filteredThreads.filter(
            (thread) => normalizeNoteThreadCategory(thread.category) === category.id
        ),
    })).filter((group) => group.threads.length > 0);

    const folderHref = (category: string | null) => {
        const query = new URLSearchParams();
        if (category) query.set("category", category);
        if (searchQuery) query.set("q", searchQuery);
        return query.size ? `/notes?${query}` : "/notes";
    };
    const formatDate = (date: Date) => new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(date);

    return (
        <PageContainer>
            <PageHeader icon={<AreaIcon icon={FileText} />}
                title="Playbooks"
                description="Your team's guides, procedures, and shared knowledge."
                actions={
                    <ButtonLink href="/notes/new" variant="primary">
                        <Plus /> New thread
                    </ButtonLink>
                }
            />

            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[210px_minmax(0,1fr)]">
                <aside className="space-y-5 lg:sticky lg:top-6">
                    <nav aria-label="Playbook folders">
                        
                        <div className="flex flex-wrap gap-1 lg:flex-col">
                            {[{ id: null, label: "All playbooks", count: threads.length }, ...NOTE_THREAD_CATEGORIES.map((category) => ({ ...category, count: folderCounts[category.id] || 0 }))].map((category) => {
                                const selected = activeCategory === category.id;
                                const Icon = category.id ? Folder : Files;
                                return <Link key={category.id || "all"} href={folderHref(category.id)} aria-current={selected ? "page" : undefined}
                                    className={cn("flex h-8 items-center gap-2 rounded-md px-2.5 text-[13px] transition-colors focus-ring", selected ? "bg-foreground/7 font-medium text-foreground" : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground")}>
                                    <Icon className="h-3.5 w-3.5 shrink-0" />
                                    <span className="flex-1">{category.label}</span>
                                    <span className="ml-3 text-xs tabular-nums text-subtle-foreground">{category.count}</span>
                                </Link>;
                            })}
                        </div>
                    </nav>
                    {!session?.user?.id && <p className="px-2.5 text-xs leading-relaxed text-muted-foreground">Sign in to create threads and replies.</p>}
                </aside>

                <div className="min-w-0 space-y-5">
                    <form method="get" className="flex items-center gap-2" role="search">
                        {activeCategory && <input type="hidden" name="category" value={activeCategory} />}
                        <div className="relative min-w-0 flex-1">
                            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground" />
                            <Input id="playbook-search" name="q" type="search" aria-label="Search playbooks" defaultValue={searchQuery} placeholder="Search titles and content..." className="pl-9" />
                        </div>
                        <Button type="submit" size="md">Search</Button>
                    </form>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-baseline gap-2">
                            <h2 className="text-base font-semibold text-foreground">{activeCategory ? getNoteThreadCategoryLabel(activeCategory) : "All playbooks"}</h2>
                            <span className="text-xs text-muted-foreground">{filteredThreads.length} {filteredThreads.length === 1 ? "thread" : "threads"}</span>
                        </div>
                        {searchQuery ? <Link href={activeCategory ? `/notes?category=${activeCategory}` : "/notes"} className="text-xs text-primary hover:underline focus-ring">Clear search</Link> :
                            <span className="text-xs text-subtle-foreground">Recently updated in each folder</span>}
                    </div>

                    {filteredThreads.length === 0 ? (
                        <EmptyState title={searchQuery ? "No matching playbooks" : activeCategory ? "This folder is empty" : "Your library starts here"}
                            description={searchQuery ? "Try a different search or browse another folder." : "Create a thread to share a guide, procedure, or discussion with your team."} />
                    ) : (
                        <div className="space-y-6">
                            {groupedThreads.map((group) => (
                                <section key={group.id} aria-label={group.label} className="space-y-2">
                                    {!activeCategory && <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
                                        <Folder className="h-3.5 w-3.5" /><h3 className="font-medium">{group.label}</h3>
                                        <span className="text-subtle-foreground">{group.threads.length}</span>
                                    </div>}
                                    <div className="divide-y divide-border overflow-hidden aui-card">
                                        {group.threads.map((thread) => {
                                            const lastActivity = new Date(Math.max(thread.updatedAt.getTime(), thread.replies[0]?.createdAt.getTime() || 0));
                                            const replies = thread._count.replies;
                                            return <Link key={thread.id} href={`/notes/${thread.id}`} className="group block p-4 transition-colors hover:bg-muted/40 focus-ring sm:p-5">
                                                <div className="flex items-start gap-3 sm:gap-4">
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-start justify-between gap-3">
                                                            <h4 className="line-clamp-2 break-words text-sm font-semibold leading-6 text-foreground transition-colors group-hover:text-primary">{thread.title || "Untitled playbook"}</h4>
                                                            <ChevronRight aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-subtle-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                                                        </div>
                                                        <div className="mt-1 line-clamp-2 break-words text-sm leading-6 text-muted-foreground">
                                                            <ReactMarkdown remarkPlugins={[remarkGfm]} allowedElements={[]} unwrapDisallowed skipHtml>{thread.content}</ReactMarkdown>
                                                        </div>
                                                        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-subtle-foreground">
                                                            <span className="inline-flex min-w-0 items-center gap-1.5">
                                                                <Avatar src={thread.author.image} name={thread.author.name} size="xs" />
                                                                <span className="max-w-40 truncate text-muted-foreground">{thread.author.name || "Unknown"}</span>
                                                            </span>
                                                            <span className="inline-flex items-center gap-1.5" title={`Created ${formatDate(thread.createdAt)}`}>
                                                                Updated {formatDate(lastActivity)}
                                                            </span>
                                                            <span className="inline-flex items-center gap-1.5">
                                                                {replies} {replies === 1 ? "reply" : "replies"}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            </Link>;
                                        })}
                                    </div>
                                </section>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </PageContainer>
    );
}
