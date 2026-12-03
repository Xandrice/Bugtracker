"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AssigneePicker } from "@/components/issues/AssigneePicker";
import { updateIssueAssignees } from "@/app/actions";
import type { IssueAssigneeUser } from "@/lib/issue-assignees";

export function AssigneeSelect({
    issueId,
    defaultValues,
    users,
    currentUserId,
}: {
    issueId: string;
    defaultValues: string[];
    users: IssueAssigneeUser[];
    /** Enables the Claim shortcut, which adds this user to the saved assignees. */
    currentUserId?: string | null;
}) {
    const router = useRouter();
    const [value, setValue] = useState(defaultValues);
    const [pending, startTransition] = useTransition();
    const [saving, setSaving] = useState<"update" | "claim" | null>(null);
    const [error, setError] = useState("");
    const canClaim = !!currentUserId && !defaultValues.includes(currentUserId);

    function save(assigneeIds: string[], action: "update" | "claim") {
        setError("");
        setSaving(action);
        startTransition(async () => {
            try {
                const result = await updateIssueAssignees(issueId, assigneeIds);
                if (result.error) setError(result.error);
                else router.refresh();
            } catch {
                setError("Could not save assignees. Please try again.");
            }
        });
    }

    return (
        <form
            onSubmit={event => {
                event.preventDefault();
                save(value, "update");
            }}
            className="space-y-2"
        >
            <AssigneePicker users={users} value={value} onChange={setValue} disabled={pending} />
            <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" size="xs" disabled={pending}>
                    {pending && saving === "update" && <Loader2 className="h-3 w-3 animate-spin" />}
                    Update assignees
                </Button>
                {canClaim && currentUserId && (
                    <Button
                        type="button"
                        size="xs"
                        disabled={pending}
                        title="Assign this issue to yourself"
                        // Claiming keeps whoever is already assigned and ignores unsaved picker edits.
                        onClick={() => save([...defaultValues, currentUserId], "claim")}
                    >
                        {pending && saving === "claim" && <Loader2 className="h-3 w-3 animate-spin" />}
                        Claim
                    </Button>
                )}
            </div>
            {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        </form>
    );
}
