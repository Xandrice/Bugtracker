-- REST API (/api/v1): tokens, rate limits, idempotency, audit, change feed, row versions.
-- Every statement is idempotent, so the file can also be run with `prisma db execute`
-- after `prisma db push` (which does not create the triggers below).

-- AlterTable
ALTER TABLE "Issue" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "IssueTemplate" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Note" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ProjectMember" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "StaffRole" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "AppSetting" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "IssueActivity" ADD COLUMN IF NOT EXISTS "via" TEXT;

-- AlterTable
ALTER TABLE "SavedView" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Incident" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Release" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "PlayerReport" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "StaffAuditEvent" ADD COLUMN IF NOT EXISTS "via" TEXT;

-- AlterTable
ALTER TABLE "CompensationRequest" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ScheduleCategory" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE IF NOT EXISTS "ApiToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "scopes" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,
    "revokedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ApiRateLimit" (
    "tokenId" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ApiRateLimit_pkey" PRIMARY KEY ("tokenId","windowStart")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ApiIdempotencyKey" (
    "id" TEXT NOT NULL,
    "tokenId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "statusCode" INTEGER,
    "responseBody" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiIdempotencyKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ApiAuditEvent" (
    "id" TEXT NOT NULL,
    "tokenId" TEXT,
    "tokenName" TEXT NOT NULL,
    "userId" TEXT,
    "method" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "status" INTEGER NOT NULL,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ChangeEvent" (
    "id" BIGSERIAL NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "op" TEXT NOT NULL,
    "parentId" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChangeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ApiToken_tokenHash_key" ON "ApiToken"("tokenHash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ApiToken_userId_idx" ON "ApiToken"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ApiRateLimit_windowStart_idx" ON "ApiRateLimit"("windowStart");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ApiIdempotencyKey_createdAt_idx" ON "ApiIdempotencyKey"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ApiIdempotencyKey_tokenId_key_key" ON "ApiIdempotencyKey"("tokenId", "key");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ApiAuditEvent_createdAt_idx" ON "ApiAuditEvent"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ApiAuditEvent_tokenId_createdAt_idx" ON "ApiAuditEvent"("tokenId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ChangeEvent_createdAt_idx" ON "ChangeEvent"("createdAt");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ApiToken_userId_fkey') THEN
    ALTER TABLE "ApiToken" ADD CONSTRAINT "ApiToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END;
$$;

-- Row versions: every UPDATE increments "version", whether it comes from the UI,
-- Discord intake or the API, so the UI code does not need to know about it.
CREATE OR REPLACE FUNCTION "rops_bump_version"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."version" := OLD."version" + 1;
  RETURN NEW;
END;
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Issue','IssueTemplate','Note','ProjectMember','StaffRole','AppSetting','SavedView','Incident','Release','PlayerReport','CompensationRequest','ScheduleCategory'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS "rops_version" ON %I', t);
    EXECUTE format('CREATE TRIGGER "rops_version" BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION "rops_bump_version"()', t);
  END LOOP;
END;
$$;

-- Change feed for GET /api/v1/events. Arguments: entity, id column, parent column, user column.
CREATE OR REPLACE FUNCTION "rops_change_event"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  row_data jsonb;
  entity_name text := TG_ARGV[0];
  parent_value text;
BEGIN
  IF TG_OP = 'DELETE' THEN row_data := to_jsonb(OLD); ELSE row_data := to_jsonb(NEW); END IF;
  -- Skip updates that changed nothing but the version/sync bookkeeping.
  IF TG_OP = 'UPDATE' AND (to_jsonb(OLD) - 'version' - 'updatedAt' - 'discordSyncedAt') = (to_jsonb(NEW) - 'version' - 'updatedAt' - 'discordSyncedAt') THEN
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME = 'Note' THEN
    entity_name := CASE WHEN row_data->>'issueId' IS NOT NULL THEN 'comment' ELSE 'playbook' END;
    parent_value := COALESCE(row_data->>'issueId', row_data->>'parentId');
  ELSIF TG_ARGV[2] <> '' THEN
    parent_value := row_data->>TG_ARGV[2];
  END IF;
  -- Qualify with the triggering table's schema so a custom ?schema= keeps working.
  -- A feed failure must never block the write itself.
  BEGIN
    EXECUTE format('INSERT INTO %I."ChangeEvent" ("entity", "entityId", "op", "parentId", "userId", "createdAt") VALUES ($1, $2, $3, $4, $5, clock_timestamp())', TG_TABLE_SCHEMA)
    USING entity_name, row_data->>TG_ARGV[1], lower(TG_OP), parent_value, CASE WHEN TG_ARGV[3] <> '' THEN row_data->>TG_ARGV[3] END;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'rops_change_event failed for %: %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

DO $$
DECLARE spec text[];
BEGIN
  FOREACH spec SLICE 1 IN ARRAY ARRAY[
    ARRAY['Issue', 'issue', 'id', 'parentIssueId', ''],
    ARRAY['IssueAssignee', 'issue_assignee', 'issueId', 'issueId', 'userId'],
    ARRAY['IssueWatcher', 'issue_watcher', 'issueId', 'issueId', 'userId'],
    ARRAY['IssueLink', 'issue_link', 'id', 'sourceId', ''],
    ARRAY['_IssueToScheduleCategory', 'issue_category', 'A', 'A', ''],
    ARRAY['Note', 'note', 'id', '', 'authorId'],
    ARRAY['Release', 'milestone', 'id', '', ''],
    ARRAY['ReleaseIssue', 'milestone_issue', 'releaseId', 'issueId', ''],
    ARRAY['_ReleaseToScheduleCategory', 'milestone_category', 'A', 'A', ''],
    ARRAY['ScheduleCategory', 'schedule_category', 'id', '', ''],
    ARRAY['Incident', 'incident', 'id', '', ''],
    ARRAY['PlayerReport', 'modlog', 'id', '', ''],
    ARRAY['CompensationRequest', 'compensation', 'id', '', ''],
    ARRAY['IssueTemplate', 'issue_template', 'id', '', ''],
    ARRAY['SavedView', 'saved_view', 'id', '', 'userId'],
    ARRAY['Notification', 'notification', 'id', 'issueId', 'userId'],
    ARRAY['ProjectMember', 'member', 'id', '', ''],
    ARRAY['StaffRole', 'staff_role', 'id', '', ''],
    ARRAY['AppSetting', 'setting', 'key', '', '']
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS "rops_change" ON %I', spec[1]);
    EXECUTE format('CREATE TRIGGER "rops_change" AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "rops_change_event"(%L, %L, %L, %L)', spec[1], spec[2], spec[3], spec[4], spec[5]);
  END LOOP;
END;
$$;
