# Renegade Ops Staff Panel API

A REST API for the staff panel, so a local app (such as Bot Office) can do on the panel what you can do in the web UI.

- **Base URL:** `https://dashboard.renegaderp.net/api/v1`
- **Machine-readable spec (OpenAPI 3.1):** `https://dashboard.renegaderp.net/api/v1/openapi.json`. Import it into Postman or Insomnia, or generate a client from it.

The API acts **as you**. Every request runs the same permission checks as the web UI, with your current role, and the token's scopes can only narrow that further. Comments, status changes and assignments post to Discord, notify people, and appear in the change log exactly as when you do them in the browser. Change-log entries are labelled *via API (your token name)*.

## 1. Create a token

1. Sign in to the panel and open **Settings > API tokens**.
2. Enter a name (for example `Bot Office`). This name appears in change logs.
3. Choose an expiry (default 90 days, maximum 365).
4. Tick the scopes the app needs (see [Scopes](#scopes)). Admin areas, game-affecting writes and deletes start unticked; tick them only if the bot really needs them.
5. Select **Create token** and copy it. **It is shown once.** The panel stores only a hash of it.

Keep the token secret:

- Store it in an environment variable or your operating system's credential store, never in source code, config files you share, screenshots or chat.
- If it leaks, revoke it in **Settings > API tokens** and create a new one. Revocation takes effect on the next request.
- A token sent in a URL is refused **and revoked automatically**, because URLs end up in logs and history.

The examples below read the token from an environment variable:

```bash
# macOS / Linux / Git Bash
export RENEGADE_TOKEN="paste-your-token-here"   # then clear your shell history
```

```powershell
# Windows PowerShell (current session only)
$env:RENEGADE_TOKEN = Read-Host "Token"
```

## 2. Make requests

Send the token in the `Authorization` header over HTTPS. Plain HTTP is refused.

```bash
curl -s https://dashboard.renegaderp.net/api/v1/me \
  -H "Authorization: Bearer $RENEGADE_TOKEN"
```

```powershell
$h = @{ Authorization = "Bearer $env:RENEGADE_TOKEN" }
Invoke-RestMethod https://dashboard.renegaderp.net/api/v1/me -Headers $h
```

`GET /me` returns your member, role, effective permissions (what you may do *and* what the token allows) and the token's scopes. Call it first.

## Conventions

| Topic | Rule |
|---|---|
| Format | JSON in and out. Send `Content-Type: application/json` with a body. |
| Times | ISO 8601 in UTC, e.g. `2026-11-28T14:05:00.000Z`. Calendar dates (due, start, target) are `YYYY-MM-DD`. |
| Issue keys | Use the short key shown in the UI (e.g. `k7m3qp2a`); internal ids also work. |
| Versions | Every record has `updatedAt` and `version`. Edits must send the `version` you last read; if someone changed the record since, you get **409 `version_conflict`**. Re-read and retry. |
| Retries | `POST` endpoints that create something accept an `Idempotency-Key` header (any unique string, up to 255 characters). Retrying with the same key and body returns the first response (header `Idempotent-Replayed: true`) and never creates a duplicate. Keys last 24 hours. |
| Paging | List endpoints return `nextCursor`; pass it back as `?cursor=`. `null` means there is nothing more. |
| Rate limit | 120 requests per minute per token. Every response has `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`. Over the limit you get **429** with `Retry-After` (seconds). |
| Errors | Always `{ "error": { "code", "message", "details" } }`. See [Errors](#errors). |
| Player data | Staff-tool endpoints return only the fields the matching panel page shows. |

## Examples

### What should I work on?

```bash
# My open work, most recently updated first (subtasks are included as their own items, with parentKey)
curl -s "https://dashboard.renegaderp.net/api/v1/issues?assignee=me&status=ACTIVE&limit=50" \
  -H "Authorization: Bearer $RENEGADE_TOKEN"

# Unassigned urgent or high bugs due by the end of the year
curl -s "https://dashboard.renegaderp.net/api/v1/issues?assignee=unassigned&type=BUG&priority=URGENT,HIGH&dueBefore=2026-12-31" \
  -H "Authorization: Bearer $RENEGADE_TOKEN"
```

Filters: `assignee` (`me`, `unassigned` or a member id from `/meta`), `status` (comma list or `ACTIVE`), `type`, `priority`, `severity`, `dueBefore`, `dueAfter`, `hasDueDate`, `updatedSince`, `search`, `watching=true`, `reporter=me`, `subtasks=include|exclude|only`, `order=updated_desc|updated_asc`, `limit`, `cursor`.

### Claim an issue

```bash
curl -s -X POST https://dashboard.renegaderp.net/api/v1/issues/k7m3qp2a/claim \
  -H "Authorization: Bearer $RENEGADE_TOKEN"
```

This assigns the issue to you only if nobody holds it at that moment. If someone does (or claims it at the same instant), you get **409 `already_assigned`** with the current assignees in `details`. Claiming an issue you already hold alone returns 200.

### Comment

`internal` is **required**. `true` keeps the comment on the panel only. `false` makes it a normal comment: it is posted to the issue's Discord thread, if there is one, and notifies assignees and watchers.

```bash
curl -s -X POST https://dashboard.renegaderp.net/api/v1/issues/k7m3qp2a/comments \
  -H "Authorization: Bearer $RENEGADE_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: bot-comment-k7m3qp2a-0001" \
  -d '{ "body": "Reproduced on the test server; looking into the garage callback.", "internal": true }'
```

### Edit an issue (with its version)

```bash
# 1. Read it and note "version"
curl -s https://dashboard.renegaderp.net/api/v1/issues/k7m3qp2a -H "Authorization: Bearer $RENEGADE_TOKEN"

# 2. Send only what changes, plus that version
curl -s -X PATCH https://dashboard.renegaderp.net/api/v1/issues/k7m3qp2a \
  -H "Authorization: Bearer $RENEGADE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "version": 7, "status": "IN_PROGRESS", "priority": "HIGH", "dueDate": "2026-12-05" }'
```

Editable fields: `title`, `description`, `type`, `priority`, `severity`, `status`, `environment`, `tags`, `resourceName`, `serverVersion`, `reproductionSteps`, `expectedBehavior`, `label`, `storyPoints`, `dueDate`, `startDate`, `categoryIds`, `assigneeIds` (replaces all; `[]` unassigns), `discordPost`. Use `POST /issues/{key}/resolve` and `/reopen` for the Resolve and Reopen buttons.

### Create an issue

```bash
curl -s -X POST https://dashboard.renegaderp.net/api/v1/issues \
  -H "Authorization: Bearer $RENEGADE_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: bot-new-issue-2026-11-28-001" \
  -d '{ "templateSlug": "bug", "title": "Police MDT fails to load off duty", "priority": "HIGH", "resourceName": "police-mdt" }'
```

`templateSlug` is optional; it fills any field you leave out from that issue template (see `GET /meta`).

### Stay in sync by polling

Bot Office has no public address, so it polls. `GET /events` lists every change made through the UI, Discord or the API, in order. That includes deletions and unassignments, which `updatedSince` filters cannot show.

```bash
# First run: get the current position (returns no events)
curl -s https://dashboard.renegaderp.net/api/v1/events -H "Authorization: Bearer $RENEGADE_TOKEN"
# -> { "events": [], "nextCursor": "18342", "hasMore": false }

# Every 30-60 seconds: ask for what happened since
curl -s "https://dashboard.renegaderp.net/api/v1/events?cursor=18342&limit=200" -H "Authorization: Bearer $RENEGADE_TOKEN"
```

Each event looks like:

```json
{ "id": "18343", "type": "issue_assignee.delete", "entity": "issue_assignee", "entityId": "cm…", "op": "delete",
  "parentId": "cm…", "issueKey": "k7m3qp2a", "userId": "cm…", "at": "2026-11-28T14:05:00.000Z" }
```

Recipe:

1. Save `nextCursor` after every call. If `hasMore` is `true`, call again straight away.
2. For each event, re-fetch what you care about (e.g. `GET /issues/{issueKey}`); a `*.delete` on `issue` means the issue is gone.
3. Treat delivery as *at least once*: handle the same event twice safely.
4. Events appear about 5 seconds after the change and are kept for 30 days. A cursor older than that returns **410 `cursor_expired`**: resync with the list endpoints and start again from a fresh cursor.

Entity types: `issue`, `issue_assignee`, `issue_watcher`, `issue_link`, `issue_category`, `comment`, `issue_template`, `milestone`, `milestone_issue`, `milestone_category`, `schedule_category`, `playbook`, `incident`, `modlog`, `compensation`, `member`, `staff_role`, `setting`, plus your own `notification` and `saved_view`. You only receive entities your scopes can read.

### Minimal polling loop (Node 18+)

```js
const BASE = "https://dashboard.renegaderp.net/api/v1";
const headers = { Authorization: `Bearer ${process.env.RENEGADE_TOKEN}` };

async function api(path, init = {}) {
  for (;;) {
    const res = await fetch(BASE + path, { ...init, headers: { ...headers, ...init.headers } });
    if (res.status === 429) { await new Promise(r => setTimeout(r, Number(res.headers.get("retry-after") || 5) * 1000)); continue; }
    const body = res.status === 204 ? null : await res.json();
    if (!res.ok) throw Object.assign(new Error(body.error.message), { status: res.status, code: body.error.code, details: body.error.details });
    return body;
  }
}

let cursor = (await api("/events")).nextCursor; // persist this between runs
setInterval(async () => {
  let page;
  do {
    page = await api(`/events?cursor=${cursor}&limit=200`);
    for (const event of page.events) {
      if (event.issueKey) console.log(event.type, event.issueKey); // re-fetch and update your task list here
    }
    cursor = page.nextCursor;
  } while (page.hasMore);
}, 30_000);
```

## Scopes

Each area has separate read and write scopes. A write scope includes the matching read scope. **Write scopes never add permissions your role doesn't have.**

| Scope | Allows | Default |
|---|---|---|
| `issues:read` | Issues, subtasks, comments, links, watchers, change log, backlog, board, triage, search, saved views, notifications, home counts | on |
| `issues:write` | Create and edit issues, claim, comment, subtasks, links, watch, Discord threads, backlog order, bulk edit, saved views, mark notifications read | on |
| `roadmap:read` / `roadmap:write` | Milestones, schedule categories, Gantt moves | on |
| `playbooks:read` / `playbooks:write` | Team notes folders, threads, replies | on |
| `incidents:read` / `incidents:write` | Incidents (create, change status) | on |
| `modlog:read` / `modlog:write` | Mod log (create posts to the mod-log channel; status and assignee) | on |
| `logs:read` | Guided log search, player log search, CSV export | on |
| `logs:advanced` | LogsQL, tenant switching, unredacted fields, event catalog | off |
| `staff:read` | Staff dashboard, snapshots, economy, player and vehicle search, player profiles, staff audit | on |
| `staff:write` | Capture a snapshot, refresh the FiveM schema cache | off |
| `compensation:read` | View compensation requests | on |
| `players:write` | **Game:** toggle ban and whitelist | off |
| `vehicles:write` | **Game:** put away, toggle stored | off |
| `compensation:write` | File, assign, approve, deny, reopen, mark paid | off |
| `members:read` / `members:write` | **Admin:** members, staff roles and permissions | off |
| `settings:read` / `settings:write` | **Admin:** Discord forum and mod-log channel settings, issue templates | off |
| `export:read` | **Admin:** full project export (contains member emails) | off |
| `delete` | Needed *in addition* to the write scope to delete issues, comments, milestones, schedule categories, playbook threads and replies, members and staff roles | off |

Not possible through the API at all: creating, editing or revoking tokens; **Delete all project data**; and changing your own member's role, permissions or membership.

Only an Owner's token can give or take away the Owner role (403 `forbidden` otherwise), and the last Owner cannot be demoted or removed (422 `unprocessable`).

## Errors

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `invalid_request`, `invalid_json`, `token_in_url` | Bad input; `details.fields` lists each problem |
| 401 | `unauthenticated`, `invalid_token`, `token_expired`, `token_revoked`, `member_removed` | Fix or replace the token |
| 403 | `insufficient_scope` (`details.required` lists what's missing), `forbidden` (your role can't do this), `role_not_allowed`, `https_required` | Not allowed |
| 404 | `not_found`, `route_not_found` | No such record or endpoint |
| 409 | `version_conflict`, `already_assigned`, `conflict`, `state_changed`, `idempotency_in_progress` | Re-read and decide |
| 410 | `cursor_expired` | Resync, then poll from a fresh cursor |
| 422 | `unprocessable`, `idempotency_key_reused` | The panel refused the change (the message says why) |
| 429 | `rate_limited` | Wait `Retry-After` seconds |
| 5xx | `internal_error`, `game_db_unavailable`, `logs_unavailable` | Re-read before retrying a write |

## Endpoints

All paths are relative to `https://dashboard.renegaderp.net/api/v1`. The OpenAPI document has the request and response details for each one.

### Core

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/openapi.json` | OpenAPI 3.1 document | none (public) |
| GET | `/me` | The token's member, role, permissions and scopes | any token |
| GET | `/meta` | Enumerations, categories, templates and assignable members | any token |
| GET | `/home` | Home dashboard counts and recent activity | `issues:read` |
| GET | `/events` | Change feed for polling | any token |

### Issues

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/issues` | List issues and subtasks | `issues:read` |
| POST | `/issues` | Create an issue *(Idempotency-Key)* | `issues:write` |
| GET | `/issues/{key}` | Get an issue with comments, subtasks, links and change log | `issues:read` |
| PATCH | `/issues/{key}` | Edit an issue | `issues:write` |
| DELETE | `/issues/{key}` | Delete an issue | `issues:write` `delete` |
| POST | `/issues/{key}/resolve` | Resolve an issue (status DONE) | `issues:write` |
| POST | `/issues/{key}/reopen` | Reopen an issue (status OPEN) | `issues:write` |
| POST | `/issues/{key}/claim` | Assign to me if still unassigned | `issues:write` |
| GET | `/issues/{key}/changelog` | Change log, newest first | `issues:read` |
| PUT | `/issues/{key}/watch` | Watch an issue | `issues:write` |
| DELETE | `/issues/{key}/watch` | Stop watching an issue | `issues:write` |
| POST | `/issues/{key}/discord-thread` | Start a Discord forum thread for the issue | `issues:write` |

### Triage

| Method | Path | What it does | Scopes |
|---|---|---|---|
| POST | `/issues/bulk` | Bulk edit up to 100 issues | `issues:write` |
| GET | `/triage` | Triage queue (unassigned OPEN issues) | `issues:read` |

### Comments

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/issues/{key}/comments` | List comments (oldest first) | `issues:read` |
| POST | `/issues/{key}/comments` | Add a comment *(Idempotency-Key)* | `issues:write` |
| PATCH | `/comments/{id}` | Edit a comment | `issues:write` |
| DELETE | `/comments/{id}` | Delete a comment (also removes the Discord copy) | `issues:write` `delete` |
| POST | `/comments/{id}/retry-discord` | Retry sending a failed comment to Discord | `issues:write` |

### Subtasks

| Method | Path | What it does | Scopes |
|---|---|---|---|
| POST | `/issues/{key}/subtasks` | Create a subtask *(Idempotency-Key)* | `issues:write` |
| DELETE | `/issues/{key}/subtasks/{subtaskKey}` | Detach a subtask (it becomes a normal issue) | `issues:write` |

### Links

| Method | Path | What it does | Scopes |
|---|---|---|---|
| POST | `/issues/{key}/links` | Link two issues *(Idempotency-Key)* | `issues:write` |
| DELETE | `/issues/{key}/links/{linkId}` | Remove a link (and its inverse) | `issues:write` |

### Backlog

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/backlog` | Backlog in ranked order | `issues:read` |
| POST | `/backlog/reorder` | Move a backlog issue between two others | `issues:write` |

### Board

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/board` | Main board columns | `issues:read` |

### Search

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/search` | Global search (issues, notes, members, mod log) | `issues:read` |

### Saved views

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/saved-views` | My saved issue views | `issues:read` |
| POST | `/saved-views` | Save an issue view *(Idempotency-Key)* | `issues:write` |
| DELETE | `/saved-views/{id}` | Delete one of my saved views | `issues:write` |

### Notifications

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/notifications` | My notifications, newest first | `issues:read` |
| POST | `/notifications/{id}/read` | Mark one notification read | `issues:write` |
| POST | `/notifications/read-all` | Mark all my notifications read | `issues:write` |

### Roadmap

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/roadmap` | Milestones, categories, scheduled tasks and the Gantt items | `roadmap:read` |
| GET | `/milestones/{id}` | Get a milestone | `roadmap:read` |
| POST | `/milestones` | Create a milestone *(Idempotency-Key)* | `roadmap:write` |
| PATCH | `/milestones/{id}` | Edit a milestone | `roadmap:write` |
| DELETE | `/milestones/{id}` | Delete a milestone (its issues are kept) | `roadmap:write` `delete` |
| POST | `/schedule-categories` | Create a schedule category *(Idempotency-Key)* | `roadmap:write` |
| PATCH | `/schedule-categories/{id}` | Rename or recolor a category | `roadmap:write` |
| DELETE | `/schedule-categories/{id}` | Delete a category (removes its tags, keeps the items) | `roadmap:write` `delete` |
| POST | `/schedule/move` | Move or resize a Gantt item | `roadmap:write` |

### Incidents

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/incidents` | List and search incidents | `incidents:read` |
| GET | `/incidents/{id}` | Get an incident | `incidents:read` |
| POST | `/incidents` | Create an incident *(Idempotency-Key)* | `incidents:write` |
| PATCH | `/incidents/{id}` | Change an incident's status | `incidents:write` |

### Mod log

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/modlog` | List and search mod-log entries | `modlog:read` |
| GET | `/modlog/members` | Members that can be the subject of an entry | `modlog:read` |
| GET | `/modlog/{id}` | Get a mod-log entry | `modlog:read` |
| POST | `/modlog` | Create a mod-log entry *(Idempotency-Key)* | `modlog:write` |
| PATCH | `/modlog/{id}` | Change status or assignee | `modlog:write` |

### Playbooks

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/playbooks/folders` | Folders with thread counts | `playbooks:read` |
| GET | `/playbooks` | List and search threads | `playbooks:read` |
| GET | `/playbooks/{id}` | Get a thread with replies | `playbooks:read` |
| POST | `/playbooks` | Create a thread *(Idempotency-Key)* | `playbooks:write` |
| PATCH | `/playbooks/{id}` | Edit a thread | `playbooks:write` |
| DELETE | `/playbooks/{id}` | Delete a thread and its replies | `playbooks:write` `delete` |
| POST | `/playbooks/{id}/replies` | Reply to a thread *(Idempotency-Key)* | `playbooks:write` |
| DELETE | `/playbooks/{id}/replies/{replyId}` | Delete a reply | `playbooks:write` `delete` |

### Logs

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/logs/search` | Search game logs (guided or LogsQL) | `logs:read` |
| GET | `/logs/export` | Export a log search as CSV (up to 1,000 rows) | `logs:read` |
| GET | `/logs/players` | Find players for a log search | `logs:read` `staff:read` |
| GET | `/logs/catalog` | Event catalog (resource/event pairs seen in the last 7 days) | `logs:advanced` |

### Staff tools

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/staff/dashboard` | Analytics dashboard metrics, 30-day history and recent staff writes | `staff:read` |
| GET | `/staff/snapshots` | Daily metric snapshot history | `staff:read` |
| POST | `/staff/snapshots` | Capture a metrics snapshot now | `staff:read` `staff:write` |
| POST | `/staff/schema/refresh` | Refresh the detected FiveM tables and columns | `staff:write` |
| GET | `/staff/economy` | Server-wide cash, bank and account totals | `staff:read` |
| GET | `/staff/players` | Search players | `staff:read` |
| GET | `/staff/players/{identifier}` | Player profile (overview, assets and history tabs) | `staff:read` |
| POST | `/staff/players/{identifier}/toggle-ban` | Toggle ban in the live game database | `staff:read` `players:write` |
| POST | `/staff/players/{identifier}/toggle-whitelist` | Toggle whitelist in the live game database | `staff:read` `players:write` |
| GET | `/staff/vehicles` | Search vehicles | `staff:read` |
| POST | `/staff/vehicles/{key}/toggle-stored` | Toggle a vehicle's stored state | `staff:read` `vehicles:write` |
| POST | `/staff/vehicles/{key}/put-away` | Put a vehicle away in a garage | `staff:read` `vehicles:write` |
| GET | `/staff/audit` | Recent staff writes to the game database | `staff:read` |

### Compensation

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/compensation` | List compensation requests | `compensation:read` |
| GET | `/compensation/{id}` | Get a compensation request | `compensation:read` |
| POST | `/compensation` | File a compensation request *(Idempotency-Key)* | `compensation:write` |
| PATCH | `/compensation/{id}` | Assign, approve, deny, reopen or mark paid | `compensation:write` |

### Members

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/members` | Members, roles and effective staff permissions | `members:read` |
| POST | `/members` | Add a member by Discord id *(Idempotency-Key)* | `members:write` |
| PATCH | `/members/{id}` | Change a member's role or staff role | `members:write` |
| PUT | `/members/{id}/permissions/{permission}` | Set a member's staff permission override | `members:write` |
| DELETE | `/members/{id}/permissions` | Clear a member's permission overrides | `members:write` |
| DELETE | `/members/{id}` | Remove a member | `members:write` `delete` |
| GET | `/staff-roles` | Staff roles and their permissions | `members:read` |
| POST | `/staff-roles` | Create a staff role (starts with no permissions) *(Idempotency-Key)* | `members:write` |
| PATCH | `/staff-roles/{id}` | Rename a staff role or change its base role | `members:write` |
| PUT | `/staff-roles/{id}/permissions/{permission}` | Set one permission on a staff role | `members:write` |
| DELETE | `/staff-roles/{id}` | Delete an unused, non-system staff role | `members:write` `delete` |

### Settings

| Method | Path | What it does | Scopes |
|---|---|---|---|
| GET | `/settings` | Discord forum and mod-log channel settings | `settings:read` |
| PUT | `/settings/discord-forums` | Set the bugs and suggestions forums | `settings:write` |
| PUT | `/settings/modlog-channel` | Set the mod-log Discord channel | `settings:write` |
| GET | `/issue-templates` | All issue templates, including archived | `settings:read` |
| POST | `/issue-templates` | Create an issue template *(Idempotency-Key)* | `settings:write` |
| PATCH | `/issue-templates/{id}` | Edit an issue template | `settings:write` |
| POST | `/issue-templates/{id}/archive` | Archive an issue template | `settings:write` |
| POST | `/issue-templates/{id}/restore` | Restore an archived template | `settings:write` |
| GET | `/export` | Full project export (same as Settings > Data export) | `export:read` |
