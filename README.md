# FiveM Tracker

Bug and feature tracker for FiveM server development (Next.js + Prisma + Auth.js).

## Local development

1. Copy envs:
   - `cp .env.example .env.local` (or create `.env.local` manually on Windows)
2. Set `DATABASE_URL` in `.env.local` to your Postgres instance.
3. Install and run:

```bash
pnpm install
pnpm dev
```

### Optional: FiveM staff tools DB

`/staff-tools` can connect to your game database (MySQL) for player and vehicle management.
Set either:

- `FIVEM_DB_URL=mysql://user:pass@host:3306/database`

or split credentials:

- `FIVEM_DB_HOST`
- `FIVEM_DB_PORT` (default `3306`)
- `FIVEM_DB_USER`
- `FIVEM_DB_PASSWORD`
- `FIVEM_DB_NAME`

### Members and the Owner role

- Membership is checked on every request, so removing someone on `/members` signs them out straight away, in every browser.
- Only an Owner can give or take away the Owner role, and the last Owner has to appoint another before leaving. A new project starts with an Admin and no Owner; until one exists, an Admin can appoint the first.

Run the sign-in, membership and Owner checks with `npm run test:access`.

### Roadmap

Signed-in users can view `/roadmap` from the Work sidebar (or the Roadmap link in the mobile header). Switch between a monthly calendar, milestone list, and rolling four-week Gantt; search or filter by status and category. The Gantt includes dated roadmap events and main-board issues with both a start date and due date (including subtasks), and opens on today plus the next 27 days. Move by a week with the arrows or return with Today. Drag bars to move them, drag either edge to resize, or focus a bar/edge and use Left/Right to change dates by one day. Changes save automatically; failed saves restore the original bar and show an error. Concurrent date changes reject stale drags. Set task dates and category tags under Schedule & categories on the issue detail page, or select a Gantt row title. Undated milestones appear under Unscheduled in the calendar. Owners, admins, and developers can create, edit, and delete milestones, set optional target dates, and link up to 100 existing issues. Linked issue completion is calculated from `DONE` issues; the milestone's overall status is set separately. Deleting a milestone keeps its issues.

Apply `prisma/migrations/20261024000000_schedule_categories/migration.sql` with `npx prisma migrate deploy` before running this version against an existing database. It adds start dates and shared category relations without changing existing due dates or milestones. Roadmap managers can create, rename, recolor, and delete categories with Manage categories. Choose among 20 named presets or enter any six-digit hex color; each event/task accepts multiple tags. Deleting a category removes its tags while preserving its events and tasks. Target dates are calendar days stored at midnight UTC. Run `npm run test:roadmap` for date/permission/mutation checks and `npm run test:roadmap:browser` for interaction and responsive checks (uses the tools installed by `npm run test:issues:setup`).

## Deploy to Vercel (migration from Render)

This app expects PostgreSQL for production on Vercel.

### 1) Move DB off Render

- Create a managed Postgres database (Neon, Supabase, or Vercel Postgres).
- Put its connection string in `DATABASE_URL`.

### 2) Configure Vercel project

- Import this GitHub repo into Vercel.
- Framework preset: Next.js.
- Build command:
  - `pnpm vercel-build`
- Install command:
  - `pnpm install`
- Output directory:
  - leave default (`.next`).

`pnpm vercel-build` runs the Next production build:

```json
"vercel-build": "next build"
```

### 3) Add Vercel environment variables

At minimum set:

- `DATABASE_URL` (managed Postgres connection string)
- `AUTH_SECRET` (random long secret)
- `AUTH_DISCORD_ID`
- `AUTH_DISCORD_SECRET`
- `AUTH_TRUST_HOST=true`

Optional:

- `NEXTAUTH_URL` (not required on Vercel, but can be set to your production URL)
- `DISCORD_BOT_TOKEN` (required for Discord replies, thread management, and DM mentions)
- `DISCORD_PUBLIC_KEY` (if receiving signed Discord interaction-style webhook requests)
- `DISCORD_WEBHOOK_SECRET` (shared-secret fallback for relayed bot gateway events)
- `VICTORIALOGS_URL` (required for in-panel logs viewer integration)
- `VICTORIALOGS_BEARER_TOKEN` (optional bearer auth for VictoriaLogs)
- `VICTORIALOGS_USERNAME` / `VICTORIALOGS_PASSWORD` (optional basic auth for VictoriaLogs)
- `VICTORIALOGS_ACCOUNT_ID` / `VICTORIALOGS_PROJECT_ID` (optional default tenant headers)
- `LOG_VIEW_ROLES` (legacy fallback for log viewing; role permissions take precedence)
- `CRON_SECRET` (required in production for the daily snapshot route)

### Player profile logs

Player profiles open on Overview, with Assets, History, and Logs sections. The shared guided explorer requires `logs.view` and player staff-tool access. Searches are locked to the player's citizenid, license, and Discord identifiers, matching either separate fields or complete tokens in `tags`. Temporary server source IDs are never used. Overview also shows ten recent events from the last 24 hours.

Use a preset range, a custom duration such as `90m` or `1h30m`, or custom start/end dates with seconds. Dates use the browser's timezone and are sent to the backend in UTC. Searches save filters in the URL. Results load in pages of 200, with timeline zoom, event details, evidence draft links, and CSV export of up to 1,000 rows. Live tail polls every five seconds and pauses while hidden or scrolled down.

Run the log, formatting, permission, and integration tests with:

```powershell
npm run test:issues:setup
npm run test:dashboard
```

### Discord forum sync notes

- Issue form now supports optional Discord channel/thread IDs.
- When an issue has linked Discord IDs, the bot posts an "added to developer tracker" message in the linked forum post/thread.
- Webhook endpoint: `/api/discord/webhooks`
- Supported inbound events: `MESSAGE_CREATE`, `MESSAGE_UPDATE`, `MESSAGE_DELETE`, and `THREAD_UPDATE`. Update the relay bot to forward edits and deletes, including `id` and `channel_id`.
- Inbound Discord comments become issue notes without requiring the Discord user to be a ProjectMember.
- If a linked thread is archived (`THREAD_UPDATE` with `archived=true`), the linked issue is auto-set to `DONE`.
- New tracker replies are mirrored through a forum webhook under the staff name/avatar, with bot fallback. Long replies are split and persisted part by part so retries resume failed sends. Linked staff mentions can ping users; everyone and role mentions are disabled.
- Internal notes never reach Discord and are hidden from signed-out visitors. Existing comments are not sent retroactively. Failed sends display a Retry button.
- Tracker-authored replies can be edited and deleted from the tracker. Discord-authored messages must be edited in Discord because the bot cannot edit another user's message; their edits and deletes are imported. Deleting mirrored messages in Discord removes the tracker reply and its remaining parts.
- Settings includes an optional archive-on-resolution toggle. Resolving posts a status line and optionally archives the thread; reopening unarchives it. Issues without a thread offer Start Discord thread using the configured bugs/suggestions forum.
- Issue pages read the database immediately. `after()` runs catch-up at most every three minutes, and visible issue pages poll every ten seconds. Busy-thread catch-up resumes older ranges across runs rather than dropping messages past one batch. Recent messages are re-read for edits; the relay handles edits to older messages and deletes.
- Give the bot Manage Webhooks, Send Messages in Threads, Manage Threads, Create Posts, and Read Message History. Manage Messages is needed when tracker staff delete another user's Discord reply.

#### Public issue creation API

Discord bots can create issues programmatically via `POST /api/issues`.

**Auth:** Header `x-discord-webhook-secret` must match `DISCORD_WEBHOOK_SECRET`. Returns 401 if missing/wrong, 500 if env var unset.

**JSON body:**
- Required: `title` (string), `discordUserId` (Discord snowflake)
- Optional: `description`, `type` (BUG|FEATURE|TASK, default BUG), `priority` (LOW|MEDIUM|HIGH|URGENT, default MEDIUM), `severity` (MINOR|MAJOR|CRITICAL|BLOCKER, default MINOR), `status` (BACKLOG|OPEN|IN_PROGRESS|REVIEW|DONE, default OPEN), `discordThreadId` or `discordPostId` (string or discord.com URL), `resourceName`, `serverVersion`, `reproductionSteps`, `expectedBehavior`, `environment`, `tags`, `label`, `discordUserName`, `discordUserAvatar`

**Behavior:**
- Discord-first: the bot creates or already has a forum thread. This API does NOT create a Discord thread.
- If `discordThreadId` is already linked to an issue, returns 200 with existing issue (no duplicate).
- After creating a new issue with a linked thread, posts a tracker notice via Discord.

**Response:** 201 (new) or 200 (existing)
```json
{
  "id": "...",
  "publicKey": "...",
  "url": "https://tracker.example.com/issues/abc123",
  "title": "...",
  "existing": false
}
```

**Example:**
```bash
curl -X POST https://tracker.example.com/api/issues \
  -H "Content-Type: application/json" \
  -H "x-discord-webhook-secret: YOUR_SECRET" \
  -d '{
    "title": "Player spawn bug in new update",
    "discordUserId": "123456789012345678",
    "description": "Players spawn underground",
    "type": "BUG",
    "priority": "HIGH",
    "severity": "MAJOR",
    "discordThreadId": "987654321098765432"
  }'
```

#### Public player-report creation API

Discord bots can create mod-log / player reports via `POST /api/reports`. Created rows attach to the player 360 when `subjectDiscordId` matches the player's Discord snowflake.

**Auth:** Same as `POST /api/issues`. Header `x-discord-webhook-secret` must match `DISCORD_WEBHOOK_SECRET`. Returns 401 if missing/wrong, 500 if env var unset.

**JSON body:**
- Required: `title` (string), `discordUserId` (reporter Discord snowflake)
- Strongly wanted: `subjectDiscordId` (accused player's Discord snowflake — this is what the player 360 uses)
- Optional: `subjectName`, `accusedPlayer`, `description`, `category` (CONDUCT|WARNING|TOXICITY|HARASSMENT|CHEATING|OTHER, default OTHER), `evidenceLinks`, `discordThreadId` or `discordPostId` (string or discord.com URL), `discordUserName`, `discordUserAvatar`, `reporterName`

**Behavior:**
- Discord-first: the bot already has the ticket/thread. This API does NOT create a Discord thread or post back into Discord.
- Resolves or creates the reporter `User` the same way as `POST /api/issues`.
- If `discordThreadId` is already linked to a report, returns 200 with the existing report (no duplicate).
- Thread id is stored on `PlayerReport.discordThreadId` (unique). Apply that column outside the Vercel build (`pnpm prisma migrate deploy` or `pnpm prisma db push`). A Discord thread link is also footnoted on `evidenceLinks` so it shows on `/reports/...`.

**Response:** 201 (new) or 200 (existing)
```json
{
  "id": "...",
  "url": "https://tracker.example.com/reports/...",
  "title": "...",
  "existing": false
}
```

**Example:**
```bash
curl -X POST https://tracker.example.com/api/reports \
  -H "Content-Type: application/json" \
  -H "x-discord-webhook-secret: YOUR_SECRET" \
  -d '{
    "title": "RDM at Legion",
    "discordUserId": "111111111111111111",
    "subjectDiscordId": "222222222222222222",
    "subjectName": "Accused Player",
    "description": "Random deathmatch after a traffic stop",
    "category": "CONDUCT",
    "evidenceLinks": "https://example.com/clip",
    "discordThreadId": "987654321098765432"
  }'
```

### VictoriaLogs notes

- Logs page endpoint: `/logs`
- Query backend: `POST /select/logsql/query`
- The page passes `AccountID` and `ProjectID` headers when configured.
- Settings role permissions control `logs.view` (guided explorer) and `logs.advanced` (raw LogsQL, tenants, and diagnostics). Moderators inherit view access, Owner/Admin inherit Advanced, and explicit role/member overrides take precedence over the environment fallback.
- Guided searches use escaped words and JSON extra filters, with server-side timeouts and sensitive-field hiding/redaction. Only Advanced users see connection diagnostics.
- Admins can inspect `/logs/catalog` for resource/event counts and samples from the last seven days. Review real event keys there before extending `src/lib/log-events.ts`; unmapped events keep their original message rather than inventing a summary.
- Serve VictoriaLogs over HTTPS when using credentials.

### Staff compensation queue

`/staff-tools/compensation` is a refund decision queue (lost items, wipe, bug loss). Staff file a request against a citizenid/identifier; a senior approves or denies; someone marks it paid after paying out in-game or via txAdmin.

This does **not** write cash, bank, or items to the live FiveM MySQL. There is no give-item or set-money action.

View access follows existing staff-tools player or economy view. Filing, assignment, approve/deny, and mark-paid require manage-player permission or an Admin / Moderator (or Owner) role.

### Issue watchers

Signed-in users can Watch / Unwatch an issue from the issue detail sidebar (People). Watchers share the existing `notifyUser` / Discord DM path:

- **STATUS_CHANGE:** reporter and assignee are *implicit* watchers (notified without a row, same as today). Explicit `IssueWatcher` rows are added to that recipient set.
- **COMMENT:** assignee is still notified; explicit watchers are added. Reporter is not auto-notified for comments unless they Watch.
- Unwatch removes only the explicit row; it does not stop reporter/assignee status notifications while those roles apply.

`/issues/me` has an Assigned / Watching filter for explicit subscriptions.

### 4) Prisma migration notes

- If your current DB is SQLite and production is Postgres, export/import your data, then apply schema to Postgres.
- Apply schema changes manually (outside the Vercel build) using either:
  - `pnpm prisma db push` (no migration history), or
  - `pnpm prisma migrate deploy` (after baseline/migrations are set up).
- Backlog ranking (`Issue.backlogRank`) ships as migration `20260823_issue_backlog_rank`. Apply it with `pnpm prisma migrate deploy`, or `pnpm prisma db push` if you are not using migration history. Do not run Prisma migrate as part of the Vercel build.
- Keeping Prisma out of build avoids accidental table drops in shared/existing databases.
- Two-way Discord chat ships as `20261004000000_discord_two_way`. Apply it with `pnpm prisma migrate deploy` **outside the build and before serving the new code**. It adds internal/sync/delivery fields on Note and a catch-up timestamp on Issue; existing comments retain sync status NONE. Webhook credentials and catch-up cursors are stored in AppSetting and must be treated as secrets.
- Multiple issue assignees ship as `20261019000000_issue_assignees`. Apply it with `pnpm prisma migrate deploy` **outside the build and before serving the new code**. It backfills existing assignments into `IssueAssignee` without removing them. Assign several people through the issue sidebar or inline list picker; bulk edits can replace or clear the whole set. Every assignee is included in My issues, the board's Assigned to me filter, and comment/status notifications. The legacy `assigneeId` column mirrors the first ID for compatibility; new integrations should use the `assignees` relation.
- Staff tools write audit (`StaffAuditEvent` — ban, whitelist, garage/storage toggles) is a Prisma table. Apply `prisma/migrations/20260823_staff_audit_events` with `pnpm prisma migrate deploy` or `pnpm prisma db push` **outside** `vercel-build` / `next build`. Do not add migrate to the Vercel build command.
- Compensation queue (`CompensationRequest`) ships as `prisma/migrations/20260823_compensation_requests`. Apply it with `pnpm prisma migrate deploy` or `pnpm prisma db push` against your Postgres instance — do not run migrate as part of `vercel-build` / `next build`.
- Issue templates (`IssueTemplate`) ship as `prisma/migrations/20260824_issue_templates`, including four seed templates (bug report, script crash, feature request, player-facing task). The INSERT is one-shot (`ON CONFLICT DO NOTHING`) so later staff edits are kept. A matching upsert also runs on `/issues/new` and `/issues/templates` for databases that used `db push` without the SQL seed. Apply the migration with `pnpm prisma migrate deploy` or `pnpm prisma db push` **outside** `vercel-build` / `next build`. Owner/Admin staff manage templates at `/issues/templates`; everyone else can optionally pick one on `/issues/new`.
- Issue watchers (`IssueWatcher`) ships as `prisma/migrations/20260824_issue_watchers`. Apply it with `pnpm prisma migrate deploy` or `pnpm prisma db push` **outside** `vercel-build` / `next build`. Reporter and assignee are implicit watchers for status changes (notified without a row). Watch / Unwatch on the issue page manages explicit subscribers, who also get comment notifications alongside the assignee.
- The REST API (`/api/v1`, see `API_README.md`) ships as `prisma/migrations/20261128000000_rest_api`. Apply it with `pnpm prisma migrate deploy` **outside the build and before serving the new code**. It adds `ApiToken`, `ApiRateLimit`, `ApiIdempotencyKey`, `ApiAuditEvent` and `ChangeEvent`, a `version` column on editable records, `updatedAt` on `ProjectMember`/`AppSetting`/`ScheduleCategory`, and `via` on `IssueActivity`/`StaffAuditEvent`. It also creates Postgres triggers (row versions and the `/api/v1/events` change feed). **`prisma db push` does not create triggers**: if you use `db push`, also run `pnpm prisma db execute --file prisma/migrations/20261128000000_rest_api/migration.sql --schema prisma/schema.prisma` (the file is idempotent and safe to re-run). No new environment variables are needed. Members create tokens in Settings > API tokens; Owners see and revoke every token and choose which roles may hold one (default Owner and Admin). Run `npm run test:api` for the API checks.
- Projects (`Project`, `Issue.projectId`) ship as `prisma/migrations/20261226000000_projects`. Apply it with `pnpm prisma migrate deploy` **outside the build and before serving the new code**: every issue query reads the new column. It only adds a table and an optional column, so existing issues are untouched and start with no project. Owners, Admins and Developers create, edit and archive projects at `/projects`; anyone who can edit issues can move them (issue sidebar, or select several in the list and choose a project). Subtasks follow their parent. Archiving hides a project and keeps its issues. Projects are not part of the REST API yet.

### Issue tracker regression checks

The All Issues, Triage, and My Issues tables use URL-backed filters and pagination (50 parent groups per page). Matching subtasks remain visible under context-only parents. Issue edits and their activity entries commit together; bulk edits report failures per issue and retain failed selections. Template changes preserve edited draft fields unless replacement is confirmed.

Migration `20260907000000_issue_list_indexes` adds indexes for the paginated lists. Apply it through your normal Prisma deployment process, outside the application build; local regression checks do not apply migrations to your configured database.

Run the isolated PostgreSQL and browser regression checks with:

```bash
npm run test:issues:setup
node node_modules/.cache/issue-test-tools/node_modules/playwright/cli.js install chromium
npm run test:issues
npm run build
npm run test:issues:browser
```

The database tests use temporary PGlite databases. Browser checks render the actual issue components with mocked navigation and server actions, using CSS from the production build. They cover draft preservation, validation, context parents, partial bulk failures, refreshed subtasks, filters, saved views, and mobile layout. They do not send Discord messages or use the configured application database. Browser screenshots are saved under `.next/issue-checks/`.

### Dashboard rollout checks

Run `npm run test:dashboard`, `npm run test:issues`, `npm run build`, and `npm run test:issues:browser`. Dashboard integration tests use mocks and temporary PostgreSQL, covering migration defaults, partial sends/retries, concurrent delivery, inbound edits/deletes, permissions, query requests, and paging.

After a production build, `npm run test:logs:preview` serves the real explorer with representative Moderator data at `http://localhost:3101/logs` for desktop/phone UI review. It mocks navigation and server actions and does not contact application databases or external services.

Rotate `DISCORD_WEBHOOK_SECRET` after deploying the removed secret logging and update the relay with the same value. If the former environment example was shared, also rotate the Postgres password, AUTH_SECRET, Discord client secret, and VictoriaLogs password. Set CRON_SECRET and HTTPS for VictoriaLogs.

Before rollout, test as a real Moderator against VictoriaLogs, inspect `/logs/catalog`, and run a test-forum round trip: send, reply, edit, delete, internal note, retry, status change, archive, and reopen. Automated checks do not exercise external Discord or game/log servers.

### 5) Cut over from Render

1. Deploy on Vercel.
2. Validate login + issue CRUD in production.
3. Point your custom domain to Vercel.
4. Disable/remove the Render service.
