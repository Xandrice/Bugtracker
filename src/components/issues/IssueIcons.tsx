import type { IssuePriority, IssueStatus } from "@/lib/issue-tokens";
import { cn } from "@/components/ui/cn";

const STATUS_COLOR: Record<IssueStatus, string> = {
    BACKLOG: "text-subtle-foreground",
    OPEN: "text-info",
    IN_PROGRESS: "text-warning",
    REVIEW: "text-purple",
    DONE: "text-success",
};
/** How much of the ring is filled, as a share of the pie's circumference. */
const STATUS_FILL: Partial<Record<IssueStatus, number>> = { IN_PROGRESS: 0.5, REVIEW: 0.78 };

/** A ring that fills as work moves along: dashed, empty, half, most, done. */
export function StatusIcon({ status, className }: { status: IssueStatus; className?: string }) {
    const fill = STATUS_FILL[status];
    return (
        <svg aria-hidden="true" viewBox="0 0 14 14" fill="none" className={cn("h-3.5 w-3.5 shrink-0", STATUS_COLOR[status], className)}>
            {status === "DONE" ? (
                <>
                    <circle cx="7" cy="7" r="6.25" fill="currentColor" />
                    <path d="m4.4 7.2 1.8 1.8 3.5-3.8" stroke="var(--background)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </>
            ) : (
                <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.5" strokeDasharray={status === "BACKLOG" ? "1.9 1.55" : undefined} />
            )}
            {fill && (
                <circle
                    cx="7" cy="7" r="1.75"
                    stroke="currentColor" strokeWidth="3.5"
                    pathLength={1} strokeDasharray={`${fill} 1`}
                    transform="rotate(-90 7 7)"
                />
            )}
        </svg>
    );
}

const PRIORITY_BARS: Record<Exclude<IssuePriority, "URGENT">, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };

/** Signal bars; urgent is a filled square, so it stands out by shape as well as colour. */
export function PriorityIcon({ priority, className }: { priority: IssuePriority; className?: string }) {
    if (priority === "URGENT") {
        return (
            <svg aria-hidden="true" viewBox="0 0 14 14" fill="none" className={cn("h-3.5 w-3.5 shrink-0 text-danger", className)}>
                <rect x="1" y="1" width="12" height="12" rx="3" fill="currentColor" />
                <path d="M7 4v3.6M7 9.9v.1" stroke="var(--background)" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
        );
    }
    const bars = PRIORITY_BARS[priority];
    return (
        <svg aria-hidden="true" viewBox="0 0 14 14" fill="currentColor" className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground", className)}>
            {[0, 1, 2].map((bar) => (
                <rect key={bar} x={1.5 + bar * 4} y={8.5 - bar * 3} width="2.75" height={4 + bar * 3} rx="0.9" opacity={bar < bars ? 1 : 0.28} />
            ))}
        </svg>
    );
}
