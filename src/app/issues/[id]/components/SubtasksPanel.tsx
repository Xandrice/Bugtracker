"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, X, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/components/ui/cn";
import {
    PRIORITY_OPTIONS,
    STATUS_META,
    TYPE_OPTIONS,
    type IssuePriority,
    type IssueStatus,
    type IssueType,
} from "@/lib/issue-tokens";
import { IssueActionForm, IssueFieldError } from "@/components/issues/IssueActionForm";
import { createSubtask, unlinkSubtask } from "@/app/actions";

export type SubtaskRow = {
    id: string;
    issueRef: string;
    title: string;
    status: IssueStatus;
    priority: IssuePriority;
    type: IssueType;
};

export function SubtasksPanel({
    parentIssueId,
    subtasks,
    canEdit,
}: {
    parentIssueId: string;
    subtasks: SubtaskRow[];
    canEdit: boolean;
}) {
    const [adding, setAdding] = useState(false);
    const [title, setTitle] = useState("");
    const [showOptions, setShowOptions] = useState(false);
    const [type, setType] = useState<string>("TASK");
    const [priority, setPriority] = useState<string>("MEDIUM");
    const [submitting, setSubmitting] = useState(false);

    const total = subtasks.length;
    const done = subtasks.filter((s) => s.status === "DONE").length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    const resetForm = () => {
        setTitle("");
        setType("TASK");
        setPriority("MEDIUM");
        setShowOptions(false);
        setAdding(false);
    };

    return (
        <div className="aui-card">
            <div className="flex min-h-10 items-center justify-between py-1 pl-3 pr-1.5">
                <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-foreground">Subtasks</span>
                    {total > 0 && (
                        <span className="text-xs text-muted-foreground">
                            {done}/{total} · {pct}%
                        </span>
                    )}
                </div>
                {canEdit && !adding && (
                    <Button type="button" variant="ghost" size="xs" onClick={() => setAdding(true)}>
                        <Plus />
                        Add
                    </Button>
                )}
            </div>

            {total > 0 && (
                <div className="px-3 pt-2">
                    <div className="h-1 w-full overflow-hidden rounded-full bg-foreground/8">
                        <div
                            className="h-full bg-success transition-[width]"
                            style={{ width: `${pct}%` }}
                        />
                    </div>
                </div>
            )}

            <div className="divide-y divide-border">
                {subtasks.length === 0 && !adding && (
                    <p className="px-3 pb-3 text-[13px] text-muted-foreground">No subtasks yet.</p>
                )}
                {subtasks.map((s) => {
                    const meta = STATUS_META[s.status];
                    return (
                        <div
                            key={s.id}
                            className="flex items-center gap-2 px-3 py-2 transition-colors hover:bg-muted/40"
                        >
                            <span
                                className={cn(
                                    "shrink-0",
                                    s.status === "DONE" ? "text-success" : "text-muted-foreground"
                                )}
                            >
                                {meta.icon}
                            </span>
                            <Link
                                href={`/issues/${s.issueRef}`}
                                className={cn(
                                    "min-w-0 flex-1 truncate text-[13px] text-foreground hover:text-primary",
                                    s.status === "DONE" && "line-through text-muted-foreground"
                                )}
                            >
                                <span className="mr-1.5 font-mono text-xs text-subtle-foreground">
                                    {s.issueRef}
                                </span>
                                {s.title}
                            </Link>
                            {canEdit && (
                                <form action={unlinkSubtask}>
                                    <input type="hidden" name="subtaskId" value={s.id} />
                                    <input
                                        type="hidden"
                                        name="parentIssueId"
                                        value={parentIssueId}
                                    />
                                    <Button type="submit" variant="ghost" size="icon-xs" title="Unlink" aria-label="Unlink">
                                                            <X />
                                                        </Button>
                                </form>
                            )}
                        </div>
                    );
                })}
            </div>

            {adding && (
                <IssueActionForm
                    action={async (formData) => {
                        setSubmitting(true);
                        try {
                            const result = await createSubtask(formData);
                            if (result?.error) return result;
                            resetForm();
                        } finally {
                            setSubmitting(false);
                        }
                    }}
                    className="space-y-2 border-t border-border p-3"
                >
                    <input type="hidden" name="parentIssueId" value={parentIssueId} />
                    {!showOptions && (
                        <>
                            <input type="hidden" name="type" value={type} />
                            <input type="hidden" name="priority" value={priority} />
                        </>
                    )}
                    <Input
                        name="title"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        aria-label="Subtask title" placeholder="Subtask title"
                        autoFocus
                        required
                    />
                    <IssueFieldError field="title" />
                    <IssueFieldError field="type" />
                    <IssueFieldError field="priority" />
                    <button
                        type="button"
                        onClick={() => setShowOptions((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                        {showOptions ? (
                            <ChevronDown className="h-3 w-3" />
                        ) : (
                            <ChevronRight className="h-3 w-3" />
                        )}
                        Type & priority
                    </button>
                    {showOptions && (
                        <div className="grid grid-cols-2 gap-2">
                            <Select
                                name="type"
                                value={type}
                                onChange={setType}
                                options={TYPE_OPTIONS}
                                size="xs"
                            />
                            <Select
                                name="priority"
                                value={priority}
                                onChange={setPriority}
                                options={PRIORITY_OPTIONS}
                                size="xs"
                            />
                        </div>
                    )}
                    <div className="flex items-center justify-end gap-1.5">
                        <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            onClick={resetForm}
                            disabled={submitting}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            size="xs"
                            variant="primary"
                            loading={submitting}
                            disabled={!title.trim()}
                        >
                            Add subtask
                        </Button>
                    </div>
                </IssueActionForm>
            )}
        </div>
    );
}
