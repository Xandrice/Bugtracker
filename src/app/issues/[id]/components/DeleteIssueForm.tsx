"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteIssue } from "@/app/actions";
import { Button } from "@/components/ui/Button";

export default function DeleteIssueForm({ issueId }: { issueId: string }) {
    const [isDeleting, setIsDeleting] = useState(false);

    return (
        <form
            action={async (formData) => {
                const confirmed = window.confirm(
                    "Delete this issue permanently? This cannot be undone."
                );
                if (!confirmed) return;
                setIsDeleting(true);
                await deleteIssue(formData);
            }}
            className="flex flex-col gap-2"
        >
            <input type="hidden" name="issueId" value={issueId} />
            <p className="text-xs text-muted-foreground">
                Permanently delete this issue. Linked subtasks become standalone issues.
            </p>
            <Button type="submit" variant="danger" size="xs" loading={isDeleting} className="self-start">
                <Trash2 />
                {isDeleting ? "Deleting…" : "Delete issue"}
            </Button>
        </form>
    );
}
