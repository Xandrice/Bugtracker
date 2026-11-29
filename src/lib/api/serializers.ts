import { getAppBaseUrl } from "@/lib/discord";
import { discordCommentDisplay, discordMessageUrl } from "@/lib/discord-format";
import { formatIssueRef } from "@/lib/issue-ids";

// Explicit field lists only: nothing (emails, tokens, raw rows) leaks by accident.

type UserLike = { id: string; name: string | null; image?: string | null } | null | undefined;

export function user(value: UserLike) {
  return value ? { id: value.id, name: value.name, image: value.image ?? null } : null;
}

function day(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

export function issueUrl(ref: string) {
  return `${getAppBaseUrl()}/issues/${ref}`;
}

export function discordThreadUrl(threadId: string | null, guildId?: string | null): string | null {
  if (!threadId) return null;
  const guild = guildId || (process.env.DISCORD_GUILD_ID || "").trim() || "@me";
  return `https://discord.com/channels/${guild}/${threadId}`;
}

type IssueRow = {
  id: string; publicKey: string | null; title: string; status: string; type: string; priority: string; severity: string;
  parentIssueId?: string | null; parentIssue?: { id: string; publicKey: string | null } | null;
  assignees?: { user: { id: string; name: string | null; image: string | null } }[];
  dueDate?: Date | null; startDate?: Date | null; storyPoints?: number | null; resourceName?: string | null; label?: string | null; tags?: string | null;
  createdAt?: Date; updatedAt: Date; version: number; backlogRank?: string | null; discordThreadId?: string | null;
  categories?: { id: string; name: string; color: string }[];
  _count?: { subtasks: number };
};

export function issueSummary(issue: IssueRow) {
  const key = formatIssueRef(issue.publicKey, issue.id);
  return {
    key,
    id: issue.id,
    parentKey: issue.parentIssue ? formatIssueRef(issue.parentIssue.publicKey, issue.parentIssue.id) : null,
    isSubtask: !!issue.parentIssueId,
    title: issue.title,
    type: issue.type,
    status: issue.status,
    priority: issue.priority,
    severity: issue.severity,
    assignees: (issue.assignees ?? []).map((row) => user(row.user)),
    startDate: day(issue.startDate),
    dueDate: day(issue.dueDate),
    storyPoints: issue.storyPoints ?? null,
    resourceName: issue.resourceName ?? null,
    label: issue.label ?? null,
    tags: issue.tags ?? null,
    categories: (issue.categories ?? []).map((c) => ({ id: c.id, name: c.name, color: c.color })),
    subtaskCount: issue._count?.subtasks ?? 0,
    hasDiscordThread: !!issue.discordThreadId,
    createdAt: issue.createdAt ?? null,
    updatedAt: issue.updatedAt,
    version: issue.version,
    url: issueUrl(key),
  };
}

type NoteRow = {
  id: string; content: string; internal: boolean; source: string; discordSyncStatus: string; discordMessageId: string | null;
  discordAuthorTag: string | null; discordDelivery: unknown; createdAt: Date; updatedAt: Date; version: number;
  author: { id: string; name: string | null; image: string | null } | null;
};

const URL_LINE = /^https?:\/\/\S+$/;

/** Discord attachments arrive as an "Attachments:" block of URLs at the end of the comment. */
export function commentAttachments(content: string): string[] {
  const index = content.lastIndexOf("\n\nAttachments:\n");
  if (index < 0) return [];
  return content.slice(index + "\n\nAttachments:\n".length).split("\n").map((line) => line.trim()).filter((line) => URL_LINE.test(line));
}

export function comment(note: NoteRow, issue: { id: string; publicKey: string | null; discordThreadId: string | null }) {
  const fromDiscord = note.source === "DISCORD";
  const delivery = note.discordDelivery && typeof note.discordDelivery === "object" ? (note.discordDelivery as Record<string, unknown>) : {};
  const guildId = typeof delivery.guildId === "string" ? delivery.guildId : null;
  return {
    id: note.id,
    issueKey: formatIssueRef(issue.publicKey, issue.id),
    body: fromDiscord ? discordCommentDisplay(note.content) : note.content,
    internal: note.internal,
    origin: fromDiscord ? "discord" : "panel",
    author: user(note.author),
    discordAuthor: fromDiscord ? note.discordAuthorTag : null,
    discord: {
      syncStatus: note.discordSyncStatus,
      messageUrl: note.discordMessageId && issue.discordThreadId ? discordMessageUrl(issue.discordThreadId, note.discordMessageId, guildId, note.content) : null,
    },
    attachments: commentAttachments(note.content),
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    version: note.version,
  };
}

export function activity(entry: { id: string; action: string; field: string | null; oldValue: string | null; newValue: string | null; via: string | null; createdAt: Date; actor: { id?: string; name: string | null; image: string | null } | null }) {
  return {
    id: entry.id,
    action: entry.action,
    field: entry.field,
    oldValue: entry.oldValue,
    newValue: entry.newValue,
    actor: entry.actor ? { id: entry.actor.id ?? null, name: entry.actor.name, image: entry.actor.image } : null,
    via: entry.via,
    createdAt: entry.createdAt,
  };
}

export function versioned<T extends { updatedAt?: Date | null; createdAt?: Date | null; version?: number }>(row: T) {
  return { updatedAt: row.updatedAt ?? row.createdAt ?? null, version: row.version ?? 1 };
}
