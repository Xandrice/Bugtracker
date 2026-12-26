"use client";

import { useState } from "react";
import { Pencil, Trash2, X, Lock, Check } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { MarkdownContent } from "@/components/ui/MarkdownContent";
import { updateIssueComment, deleteIssueComment } from "@/app/actions";
import { retryDiscordComment } from "@/app/issues/discord-actions";
import { discordCommentDisplay, discordMessageUrl } from "@/lib/discord-format";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";

export type IssueCommentItem = {
    id: string;
    content: string;
    createdAt: string;
    source: string;
    internal?: boolean;
    discordSyncStatus?: string;
    discordMessageId?: string | null;
    discordThreadId?: string | null;
    discordGuildId?: string | null;
    author: {
        id: string;
        name: string | null;
        image: string | null;
    };
};

function formatDate(iso: string) {
    return new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(iso));
}

export function IssueCommentCard({
    issueId,
    note,
    canManage,
}: {
    issueId: string;
    note: IssueCommentItem;
    canManage: boolean;
}) {
    const [editing, setEditing] = useState(false);
    const [content, setContent] = useState(note.content);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState("");
    const [retrying, setRetrying] = useState(false);
    const router = useRouter();

    const isDiscord = note.source === "DISCORD";
    // Discord does not allow bots to edit messages written by another user.
    const canEdit = canManage && !isDiscord;
    const canDelete = canManage;

    return (
        <div className="flex gap-3">
            <Avatar src={note.author.image} name={note.author.name} size="md" />
            <div className="min-w-0 flex-1 aui-card">
                <div className="flex min-h-9 items-center justify-between gap-2 pl-3 pr-1.5 pt-1">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate text-[13px] font-medium text-foreground">
                            {note.author.name || "Unknown"}
                        </span>
                        {isDiscord && (
                            <Badge size="xs">via Discord</Badge>
                        )}
                        {note.internal && <Badge size="xs" tone="warning"><Lock />Internal</Badge>}
                        {isDiscord && note.discordMessageId && note.discordThreadId && <a href={discordMessageUrl(note.discordThreadId, note.discordMessageId, note.discordGuildId, note.content)} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline">Open in Discord</a>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <span
                            className="text-xs text-muted-foreground"
                            title={note.createdAt}
                        >
                            {formatDate(note.createdAt)}
                        </span>
                        {!editing && canEdit && (
                            <Button type="button" variant="ghost" size="icon-xs" title="Edit comment" aria-label="Edit comment"
                                onClick={() => { setContent(note.content); setError(""); setEditing(true); }}>
                                <Pencil />
                            </Button>
                        )}
                        {!editing && canDelete && (
                            <form
                                action={async (formData) => {
                                    if (
                                        !window.confirm(
                                            "Delete this comment? This cannot be undone."
                                        )
                                    )
                                        return;
                                    setDeleting(true);
                                    try {
                                        await deleteIssueComment(formData);
                                        router.refresh();
                                    } catch (cause) {
                                        setError(cause instanceof Error ? cause.message : "Could not delete this comment.");
                                    } finally {
                                        setDeleting(false);
                                    }
                                }}
                            >
                                <input type="hidden" name="noteId" value={note.id} />
                                <input type="hidden" name="issueId" value={issueId} />
                                <Button type="submit" variant="ghost" size="icon-xs" loading={deleting} title="Delete comment" aria-label="Delete comment">
                                    <Trash2 />
                                </Button>
                            </form>
                        )}
                    </div>
                </div>

                {editing ? (
                    <form
                        action={async (formData) => {
                            setSaving(true);
                            try {
                                await updateIssueComment(formData);
                                setEditing(false);
                                router.refresh();
                            } catch (cause) {
                                setError(cause instanceof Error ? cause.message : "Could not update this comment.");
                            } finally {
                                setSaving(false);
                            }
                        }}
                        className="space-y-2 px-3 py-2"
                    >
                        <input type="hidden" name="noteId" value={note.id} />
                        <input type="hidden" name="issueId" value={issueId} />
                        <Textarea
                            name="content"
                            value={content}
                            onChange={(e) => setContent(e.target.value)}
                            rows={4}
                            required
                        />
                        <div className="flex items-center justify-end gap-1.5">
                            <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                onClick={() => {
                                    setContent(note.content);
                                    setEditing(false);
                                }}
                                disabled={saving}
                            >
                                <X />
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                size="xs"
                                variant="primary"
                                loading={saving}
                                disabled={!content.trim() || content === note.content}
                            >
                                <Check />
                                Save
                            </Button>
                        </div>
                    </form>
                ) : (
                    <MarkdownContent content={isDiscord ? discordCommentDisplay(note.content) : note.content} className="px-3 pb-3 pt-0.5" />
                )}
                {error && <p role="alert" className="px-3 pb-2 text-xs text-danger-ink">{error}</p>}
                {note.discordSyncStatus === "FAILED" && <div className="flex items-center gap-2 px-3 pb-2 text-xs text-warning-ink"><span>Not sent to Discord</span>{canManage && <Button size="xs" disabled={retrying} onClick={async () => { setRetrying(true); setError(""); try { await retryDiscordComment(note.id); router.refresh(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not retry."); } finally { setRetrying(false); } }}>Retry</Button>}</div>}
                {(note.discordSyncStatus === "PENDING" || note.discordSyncStatus === "SENDING") && <p role="status" className="px-3 pb-2 text-xs text-muted-foreground">Sending to Discord…</p>}
            </div>
        </div>
    );
}
