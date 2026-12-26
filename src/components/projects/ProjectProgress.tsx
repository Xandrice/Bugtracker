/** Share of a project's issues that are done. */
export function ProjectProgress({ open, done }: { open: number; done: number }) {
    const total = open + done;
    const percent = total ? Math.round((done / total) * 100) : 0;
    return (
        <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
            <span aria-hidden="true" className="h-[3px] flex-1 overflow-hidden rounded-full bg-foreground/10">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
            </span>
            <span className="tabular-nums">{total ? `${done} of ${total} done` : "No issues yet"}</span>
        </div>
    );
}
