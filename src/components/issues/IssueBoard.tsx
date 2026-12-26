"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    DndContext,
    DragOverlay,
    MouseSensor,
    TouchSensor,
    pointerWithin,
    rectIntersection,
    useDraggable,
    useDroppable,
    useSensor,
    useSensors,
    type CollisionDetection,
    type DragEndEvent,
} from "@dnd-kit/core";
import { Calendar, ListChecks, MessageSquare, MoreHorizontal, Plus, Search, X } from "lucide-react";
import { updateIssueWorkflow } from "@/app/actions";
import { formatIssueRef } from "@/lib/issue-ids";
import { describeDue } from "@/lib/issue-due";
import type { IssueAssigneeUser } from "@/lib/issue-assignees";
import type { ProjectSummary } from "@/lib/projects";
import {
    PRIORITY_META,
    PRIORITY_OPTIONS,
    STATUS_META,
    TYPE_META,
    TYPE_OPTIONS,
    type IssuePriority,
    type IssueStatus,
    type IssueType,
} from "@/lib/issue-tokens";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Menu, MenuItem, MenuLabel } from "@/components/ui/Menu";
import { Select } from "@/components/ui/Select";
import { cn } from "@/components/ui/cn";
import { ProjectChip } from "@/components/projects/ProjectIcon";
import { QuickCreateTrigger } from "./QuickCreateIssue";

export type BoardSubtask = {
    id: string;
    publicKey: string | null;
    title: string;
    status: IssueStatus;
    assignees: IssueAssigneeUser[];
};

export type BoardIssue = BoardSubtask & {
    priority: IssuePriority;
    type: IssueType;
    /** YYYY-MM-DD. */
    dueDay: string | null;
    commentCount: number;
    categories: { id: string; name: string; color: string }[];
    project: Pick<ProjectSummary, "name" | "color"> | null;
    /** Set on a subtask that has its own card because its parent is not on this board. */
    parentRef: string | null;
    subtasks: BoardSubtask[];
};

const COLUMNS: IssueStatus[] = ["BACKLOG", "OPEN", "IN_PROGRESS", "REVIEW", "DONE"];
const DUE_CLASS = { overdue: "text-danger-ink", today: "text-warning-ink", normal: "" };
const names = (users: IssueAssigneeUser[]) => users.map((user) => user.name || user.id).join(", ");
const isColumn = (id: unknown): id is IssueStatus => COLUMNS.includes(id as IssueStatus);

/** A short column still accepts drops anywhere below it, not only on its own box. */
const columnUnderPointer: CollisionDetection = (args) => {
    const hits = pointerWithin(args);
    if (hits.length || !args.pointerCoordinates) return hits;
    const { x } = args.pointerCoordinates;
    const above = args.droppableContainers.filter(({ id }) => {
        const rect = args.droppableRects.get(id);
        return rect && x >= rect.left && x <= rect.right;
    });
    return above.length === 1 ? [{ id: above[0].id }] : rectIntersection(args);
};

function AvatarStack({ users, max = 3 }: { users: IssueAssigneeUser[]; max?: number }) {
    if (!users.length) return null;
    return (
        <span className="flex shrink-0 items-center -space-x-1" title={names(users)}>
            {users.slice(0, max).map((user) => (
                <Avatar key={user.id} src={user.image} name={user.name} size="xs" className="ring-2 ring-surface" />
            ))}
            {users.length > max && <span className="pl-2 text-xs text-muted-foreground">+{users.length - max}</span>}
        </span>
    );
}

function SubtaskRow({ subtask, interactive, onMove }: {
    subtask: BoardSubtask;
    interactive: boolean;
    onMove: (id: string, status: IssueStatus) => void;
}) {
    const done = subtask.status === "DONE";
    return (
        <div className="flex items-center gap-2 py-0.5">
            {interactive ? (
                <Menu
                    label={`Status for ${subtask.title}: ${STATUS_META[subtask.status].label}`}
                    triggerClassName="flex cursor-pointer rounded-sm p-0.5 hover:bg-foreground/8 focus-ring"
                    trigger={STATUS_META[subtask.status].icon}
                >
                    <StatusMenuItems current={subtask.status} onPick={(status) => onMove(subtask.id, status)} />
                </Menu>
            ) : (
                STATUS_META[subtask.status].icon
            )}
            <Link
                href={`/issues/${formatIssueRef(subtask.publicKey, subtask.id)}`}
                draggable={false}
                className={cn("min-w-0 flex-1 truncate rounded-sm text-xs hover:text-primary focus-ring", done ? "text-muted-foreground line-through" : "text-foreground")}
            >
                {subtask.title}
            </Link>
            <AvatarStack users={subtask.assignees} max={2} />
        </div>
    );
}

function StatusMenuItems({ current, onPick }: { current: IssueStatus; onPick: (status: IssueStatus) => void }) {
    return (
        <>
            <MenuLabel>Move to</MenuLabel>
            {COLUMNS.filter((status) => status !== current).map((status) => (
                <MenuItem key={status} onClick={() => onPick(status)} className="[&>svg]:text-inherit">
                    <span className="flex">{STATUS_META[status].icon}</span>
                    {STATUS_META[status].label}
                </MenuItem>
            ))}
        </>
    );
}

function CardBody({ issue, today, menu, subtaskToggle, children }: {
    issue: BoardIssue;
    today: string;
    menu?: ReactNode;
    subtaskToggle?: { expanded: boolean; toggle: () => void };
    children?: ReactNode;
}) {
    const type = TYPE_META[issue.type];
    const due = describeDue(issue.dueDay, today, issue.status === "DONE");
    const total = issue.subtasks.length;
    const done = issue.subtasks.filter((subtask) => subtask.status === "DONE").length;
    const ref = formatIssueRef(issue.publicKey, issue.id);
    const progress = total > 0 && (
        <>
            <ListChecks aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span className="tabular-nums">{done}/{total}</span>
            <span aria-hidden="true" className="h-[3px] flex-1 overflow-hidden rounded-full bg-foreground/10">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${(done / total) * 100}%` }} />
            </span>
        </>
    );

    return (
        <>
            <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-wrap gap-1">
                    <Badge tone={type.tone} size="xs">
                        {type.tone === "neutral" && <span className="aui-badge__dot" />}
                        {type.label}
                    </Badge>
                    {issue.project && <ProjectChip project={issue.project} />}
                    {issue.categories.map((category) => (
                        <Badge key={category.id} size="xs" className="max-w-32">
                            <span className="aui-badge__dot" style={{ background: category.color }} />
                            <span className="truncate">{category.name}</span>
                        </Badge>
                    ))}
                </div>
                {menu}
            </div>
            <Link
                href={`/issues/${ref}`}
                draggable={false}
                className="mt-2 block rounded-sm text-[13px] font-medium leading-[18px] break-words text-foreground hover:text-primary focus-ring"
            >
                {issue.title}
            </Link>
            {issue.parentRef && <p className="mt-1 text-xs text-muted-foreground">Subtask of <span className="font-mono">{issue.parentRef}</span></p>}
            {progress && (subtaskToggle ? (
                <button
                    type="button"
                    onClick={subtaskToggle.toggle}
                    aria-expanded={subtaskToggle.expanded}
                    aria-label={`${done} of ${total} subtasks done. ${subtaskToggle.expanded ? "Hide" : "Show"} them`}
                    className="mt-2 flex w-full cursor-pointer items-center gap-2 rounded-sm text-xs text-muted-foreground hover:text-foreground focus-ring"
                >
                    {progress}
                </button>
            ) : (
                <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">{progress}</div>
            ))}
            {children}
            <div className="mt-2 flex min-h-5 items-center gap-1.5 text-xs text-muted-foreground">
                <span className="min-w-0 truncate font-mono text-[11px]">{ref}</span>
                <span className="flex" title={`${PRIORITY_META[issue.priority].label} priority`}>
                    {PRIORITY_META[issue.priority].icon}
                    <span className="sr-only">{PRIORITY_META[issue.priority].label} priority</span>
                </span>
                {due && (
                    <span className={cn("flex shrink-0 items-center gap-[3px] whitespace-nowrap", DUE_CLASS[due.tone])} title={due.tone === "overdue" ? `Overdue: ${issue.dueDay}` : `Due ${issue.dueDay}`}>
                        <Calendar aria-hidden="true" className="h-3 w-3" />
                        {due.label}
                    </span>
                )}
                {issue.commentCount > 0 && (
                    <span className="flex shrink-0 items-center gap-[3px] tabular-nums" title={`${issue.commentCount} comment${issue.commentCount === 1 ? "" : "s"}`}>
                        <MessageSquare aria-hidden="true" className="h-3 w-3" />
                        {issue.commentCount}
                    </span>
                )}
                <span className="ml-auto flex shrink-0"><AvatarStack users={issue.assignees} /></span>
            </div>
        </>
    );
}

const cardClass = "aui-card block p-2.5";

function BoardCard({ issue, today, interactive, onMove }: {
    issue: BoardIssue;
    today: string;
    interactive: boolean;
    onMove: (id: string, status: IssueStatus) => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const { listeners, setNodeRef, isDragging } = useDraggable({ id: issue.id, disabled: !interactive });
    // Menus and the subtask list keep their own clicks instead of starting a drag.
    const noDrag = {
        onMouseDown: (event: React.MouseEvent) => event.stopPropagation(),
        onTouchStart: (event: React.TouchEvent) => event.stopPropagation(),
    };

    return (
        <article
            ref={setNodeRef}
            aria-label={issue.title}
            {...listeners}
            className={cn(cardClass, "group/card transition-colors hover:border-border-strong", isDragging && "opacity-35")}
        >
            <CardBody
                issue={issue}
                today={today}
                subtaskToggle={{ expanded, toggle: () => setExpanded((value) => !value) }}
                menu={interactive && (
                    <div {...noDrag} className="-mr-1 -mt-1 shrink-0 md:opacity-0 md:group-focus-within/card:opacity-100 md:group-hover/card:opacity-100 md:has-[[aria-expanded=true]]:opacity-100">
                        <Menu label={`Move ${issue.title}`} triggerClassName={buttonClass({ variant: "ghost", size: "icon-xs", className: "h-6 w-6" })} trigger={<MoreHorizontal />}>
                            <StatusMenuItems current={issue.status} onPick={(status) => onMove(issue.id, status)} />
                        </Menu>
                    </div>
                )}
            >
                {expanded && (
                    <div {...noDrag} className="mt-1.5 border-t border-border pt-1.5">
                        {issue.subtasks.map((subtask) => <SubtaskRow key={subtask.id} subtask={subtask} interactive={interactive} onMove={onMove} />)}
                    </div>
                )}
            </CardBody>
        </article>
    );
}

function BoardColumn({ status, issues, interactive, children }: {
    status: IssueStatus;
    issues: BoardIssue[];
    interactive: boolean;
    children: ReactNode;
}) {
    const { setNodeRef, isOver } = useDroppable({ id: status, disabled: !interactive });
    const { label, icon } = STATUS_META[status];

    return (
        <section
            ref={setNodeRef}
            aria-label={`${label}, ${issues.length} issue${issues.length === 1 ? "" : "s"}`}
            className={cn("flex flex-col rounded-xl border border-border bg-well p-1.5 transition-colors lg:min-w-[216px] lg:max-w-[340px] lg:flex-1", isOver && "border-primary/60 bg-primary/8")}
        >
            <div className="flex h-8 items-center gap-2 pl-2 pr-0.5">
                {icon}
                <h2 className="text-[13px] font-semibold text-foreground">{label}</h2>
                <span className="text-[13px] tabular-nums text-muted-foreground">{issues.length}</span>
                {interactive && (
                    <span className="ml-auto flex">
                        <QuickCreateTrigger status={status} className={buttonClass({ variant: "ghost", size: "icon-xs", className: "h-6 w-6" })}>
                            <Plus aria-hidden="true" />
                            <span className="sr-only">New issue in {label}</span>
                        </QuickCreateTrigger>
                    </span>
                )}
            </div>
            <div className="mt-1 flex flex-col gap-1.5">
                {children}
                {interactive ? (
                    <QuickCreateTrigger status={status} className="flex h-8 cursor-pointer items-center gap-2 rounded-md px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-ring">
                        <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                        Add issue
                    </QuickCreateTrigger>
                ) : issues.length === 0 && (
                    <p className="px-2.5 py-3 text-[13px] text-muted-foreground">No issues</p>
                )}
            </div>
        </section>
    );
}

export function IssueBoard({ issues, today, interactive, assignmentFilter }: {
    issues: BoardIssue[];
    /** Server's UTC day, so due labels match on both sides. */
    today: string;
    interactive: boolean;
    assignmentFilter?: ReactNode;
}) {
    const router = useRouter();
    const [, startTransition] = useTransition();
    const [error, setError] = useState("");
    const [draggingId, setDraggingId] = useState<string | null>(null);
    // Moves shown before the server confirms them. New data from the server replaces them.
    const [moves, setMoves] = useState<{ base: BoardIssue[]; status: Record<string, IssueStatus> }>({ base: issues, status: {} });
    const [query, setQuery] = useState("");
    const [type, setType] = useState("ALL");
    const [priority, setPriority] = useState("ALL");
    const [person, setPerson] = useState<string | null>(null);

    const current = useMemo(() => {
        const moved = moves.base === issues ? moves.status : {};
        const apply = <T extends BoardSubtask>(item: T): T => (moved[item.id] ? { ...item, status: moved[item.id] } : item);
        return issues.map((issue) => ({ ...apply(issue), subtasks: issue.subtasks.map(apply) }));
    }, [issues, moves]);

    const people = useMemo(() => {
        const map = new Map<string, IssueAssigneeUser>();
        for (const issue of issues) for (const user of issue.assignees) map.set(user.id, user);
        return [...map.values()].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    }, [issues]);

    const text = query.trim().toLowerCase();
    const filtering = !!text || type !== "ALL" || priority !== "ALL" || !!person;
    const visible = current.filter((issue) =>
        (type === "ALL" || issue.type === type) &&
        (priority === "ALL" || issue.priority === priority) &&
        (!person || issue.assignees.some((user) => user.id === person)) &&
        (!text || issue.title.toLowerCase().includes(text) || formatIssueRef(issue.publicKey, issue.id).toLowerCase().includes(text))
    );

    const move = (id: string, status: IssueStatus) => {
        setError("");
        const put = (next: IssueStatus | null) => setMoves((previous) => {
            const statuses = { ...(previous.base === issues ? previous.status : {}) };
            if (next) statuses[id] = next;
            else delete statuses[id];
            return { base: issues, status: statuses };
        });
        put(status);
        startTransition(async () => {
            try {
                const result = await updateIssueWorkflow(id, { status });
                if (result?.error) throw new Error(result.error);
                router.refresh();
            } catch (cause) {
                put(null);
                setError(cause instanceof Error && cause.message ? `Could not move that issue. ${cause.message}` : "Could not move that issue. Try again.");
            }
        });
    };

    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        // A long press, so a finger can still scroll the page from a card.
        useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } })
    );
    const dragging = current.find((issue) => issue.id === draggingId);
    const onDragEnd = ({ active, over }: DragEndEvent) => {
        setDraggingId(null);
        const issue = current.find((item) => item.id === active.id);
        if (issue && over && isColumn(over.id) && over.id !== issue.status) move(issue.id, over.id);
    };

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-52">
                    <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input aria-label="Search this board" placeholder="Search issues" value={query} onChange={(event) => setQuery(event.target.value)} className="h-8 pl-8" />
                </div>
                <Select aria-label="Filter type" value={type} onChange={setType} fullWidth={false} options={[{ value: "ALL", label: "All types" }, ...TYPE_OPTIONS]} />
                <Select aria-label="Filter priority" value={priority} onChange={setPriority} fullWidth={false} options={[{ value: "ALL", label: "All priorities" }, ...PRIORITY_OPTIONS]} />
                {assignmentFilter}
                {filtering && (
                    <Button type="button" variant="ghost" onClick={() => { setQuery(""); setType("ALL"); setPriority("ALL"); setPerson(null); }}>
                        <X />
                        Clear
                    </Button>
                )}
                {people.length > 0 && (
                    <div role="group" aria-label="Filter by assignee" className="flex items-center -space-x-1 sm:ml-auto">
                        {people.map((user) => (
                            <button
                                key={user.id}
                                type="button"
                                aria-pressed={person === user.id}
                                aria-label={`Only ${user.name || user.id}`}
                                title={user.name || user.id}
                                onClick={() => setPerson((value) => (value === user.id ? null : user.id))}
                                className={cn("relative cursor-pointer rounded-full ring-2 transition-transform hover:z-10 hover:-translate-y-0.5 focus-ring", person === user.id ? "z-10 ring-primary" : "ring-background", person && person !== user.id && "opacity-45")}
                            >
                                <Avatar src={user.image} name={user.name} />
                            </button>
                        ))}
                    </div>
                )}
            </div>
            {error && <p role="alert" className="text-[13px] text-danger-ink">{error}</p>}

            <DndContext
                id="issue-board"
                sensors={sensors}
                collisionDetection={columnUnderPointer}
                onDragStart={({ active }) => setDraggingId(String(active.id))}
                onDragCancel={() => setDraggingId(null)}
                onDragEnd={onDragEnd}
            >
                <div className="flex flex-col gap-2.5 lg:flex-row lg:items-start lg:overflow-x-auto lg:pb-2">
                    {COLUMNS.map((status) => {
                        const inColumn = visible.filter((issue) => issue.status === status);
                        return (
                            <BoardColumn key={status} status={status} issues={inColumn} interactive={interactive}>
                                {inColumn.map((issue) => <BoardCard key={issue.id} issue={issue} today={today} interactive={interactive} onMove={move} />)}
                            </BoardColumn>
                        );
                    })}
                </div>
                <DragOverlay dropAnimation={null}>
                    {dragging && (
                        <div className={cn(cardClass, "rotate-1 cursor-grabbing border-border-strong shadow-pop")}>
                            <CardBody issue={dragging} today={today} />
                        </div>
                    )}
                </DragOverlay>
            </DndContext>
        </div>
    );
}
