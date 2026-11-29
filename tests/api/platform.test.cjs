/* eslint-disable @typescript-eslint/no-require-imports -- Node test harness uses CommonJS. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Prisma } = require('@prisma/client');
const { loader, root } = require('../issues/load-ts.cjs');

process.env.NODE_ENV = 'production';

const noopModule = new Proxy({}, { get: (_t, key) => (key === '__esModule' ? false : async () => undefined) });

function apiContext(overrides = {}) {
  return { tokenId: 't1', tokenName: 'Bot Office', userId: 'u-phoenix', userName: 'Phoenix', userEmail: null, userImage: null, scopes: new Set(), via: 'API (Bot Office)', created: [], expectedVersion: null, versionConflict: false, ...overrides };
}

test('db extension: tags change logs "via API", records created ids, guards one update by version', async () => {
  let config;
  class FakePrismaClient { $extends(value) { config = value; return this; } }
  const load = loader({ '@prisma/client': { Prisma, PrismaClient: FakePrismaClient } });
  const context = load('src/lib/api/context.ts');
  delete globalThis.prisma;
  loader({ '@prisma/client': { Prisma, PrismaClient: FakePrismaClient }, './api/context': context })('src/lib/db.ts');
  const hooks = config.query.$allModels;

  // Outside an API request: untouched.
  const plain = await hooks.create({ model: 'IssueActivity', args: { data: { action: 'X' } }, query: async (args) => args });
  assert.deepEqual(plain, { data: { action: 'X' } });

  const ctx = apiContext();
  await context.runWithApiContext(ctx, async () => {
    const created = await hooks.create({ model: 'IssueActivity', args: { data: { action: 'X' } }, query: async (args) => ({ id: 'a1', ...args.data }) });
    assert.equal(created.via, 'API (Bot Office)');
    const many = await hooks.createMany({ model: 'IssueActivity', args: { data: [{ action: 'A' }, { action: 'B' }] }, query: async (args) => args });
    assert.deepEqual(many.data.map((row) => row.via), ['API (Bot Office)', 'API (Bot Office)']);
    await hooks.create({ model: 'Note', args: { data: { content: 'hi' } }, query: async () => ({ id: 'n1' }) });
    assert.deepEqual(ctx.created, [{ model: 'IssueActivity', id: 'a1' }, { model: 'Note', id: 'n1' }]);
    const note = await hooks.create({ model: 'Note', args: { data: { content: 'x' } }, query: async (args) => ({ id: 'n2', ...args.data }) });
    assert.equal(note.via, undefined, 'only change-log tables get via');

    ctx.expectedVersion = { model: 'Issue', id: 'i1', version: 3, used: false };
    let seen;
    await hooks.update({ model: 'Issue', args: { where: { id: 'i1' }, data: { title: 'T' } }, query: async (args) => { seen = args.where; return {}; } });
    assert.deepEqual(seen, { id: 'i1', version: 3 }, 'first update is guarded');
    await hooks.update({ model: 'Issue', args: { where: { id: 'i1' }, data: {} }, query: async (args) => { seen = args.where; return {}; } });
    assert.deepEqual(seen, { id: 'i1' }, 'guard is one-shot');

    ctx.expectedVersion = { model: 'Issue', id: 'i1', version: 3, used: false };
    await assert.rejects(hooks.update({ model: 'Issue', args: { where: { id: 'i1' }, data: {} }, query: async () => { throw new Prisma.PrismaClientKnownRequestError('missing', { code: 'P2025', clientVersion: 't' }); } }));
    assert.equal(ctx.versionConflict, true);

    const many2 = apiContext({ expectedVersion: { model: 'Note', id: 'n1', version: 2, used: false } });
    await context.runWithApiContext(many2, () => hooks.updateMany({ model: 'Note', args: { where: { id: 'n1' }, data: {} }, query: async () => ({ count: 0 }) }));
    assert.equal(many2.versionConflict, true);
  });
});

test('auth() resolves to the token member inside an API request, and token management refuses to run there', async () => {
  const load = loader({
    'next-auth': { __esModule: true, default: () => ({ handlers: {}, signIn() {}, signOut() {}, auth: async () => null }) },
    'next-auth/providers/discord': { __esModule: true, default: () => ({}) },
    'next-auth/providers/credentials': { __esModule: true, default: () => ({}) },
    '@auth/prisma-adapter': { PrismaAdapter: () => undefined },
    'src/lib/db': { db: {} },
    'src/lib/discord': {},
  });
  const context = load('src/lib/api/context.ts');
  const { auth } = loader({
    'next-auth': { __esModule: true, default: () => ({ handlers: {}, signIn() {}, signOut() {}, auth: async () => null }) },
    'next-auth/providers/discord': { __esModule: true, default: () => ({}) },
    'next-auth/providers/credentials': { __esModule: true, default: () => ({}) },
    '@auth/prisma-adapter': { PrismaAdapter: () => undefined },
    'src/lib/db': { db: {} }, 'src/lib/discord': {}, 'src/lib/api/context': context,
  })('auth.ts');
  process.env.DEV_AUTO_AUTH = 'false';
  assert.equal(await auth(), null);
  const session = await context.runWithApiContext(apiContext(), () => auth());
  assert.equal(session.user.id, 'u-phoenix');

  const actions = loader({
    'next/cache': { revalidatePath() {} },
    '@/../auth': { auth: async () => ({ user: { id: 'u-phoenix' } }) },
    '@/lib/db': { db: {} },
    '@/lib/api/context': context,
    '@/lib/api/tokens': noopModule,
    '@/lib/permissions': { PROJECT_ROLES: ['Owner', 'Admin', 'Developer', 'Moderator', 'Member'] },
  })('src/app/settings/api-token-actions.ts');
  for (const call of [() => actions.createApiToken({ name: 'x', scopes: ['issues:read'], expiresInDays: 90 }), () => actions.revokeApiToken('t1'), () => actions.getApiTokenSettings(), () => actions.saveApiTokenRoles(['Owner'])]) {
    await assert.rejects(context.runWithApiContext(apiContext(), call), /cannot be managed through the API/);
  }
});

function loadAllRoutes() {
  const mocks = {
    'src/lib/db': { db: {} }, '@/lib/db': { db: {} },
    '@/lib/discord': { getAppBaseUrl: () => 'https://dashboard.renegaderp.net' },
    'server-only': {},
  };
  for (const name of ['@/app/actions', '@/app/staff-actions', '@/app/issues/discord-actions', '@/app/roadmap/actions', '@/app/roadmap/schedule-actions', '@/app/staff-tools/actions', '@/app/staff-tools/compensation/actions', '@/app/logs/actions', '@/app/issue-template-actions', '@/lib/fivem-db', '@/lib/fivem-inventory', '@/lib/log-service', '@/lib/victorialogs', '@/lib/staff-snapshots', '@/lib/staff-audit', '@/lib/issue-comments', '@/lib/issue-backlog', '@/lib/issue-template-store', '@/lib/staff']) mocks[name] = noopModule;
  return loader(mocks)('src/lib/api/routes/index.ts').apiRoutes;
}

test('route table and OpenAPI 3.1 document', async () => {
  const routes = loadAllRoutes();
  const seen = new Set();
  for (const route of routes) {
    const id = `${route.method} ${route.path}`;
    assert.equal(seen.has(id), false, `duplicate ${id}`);
    seen.add(id);
    if (!route.public) assert.ok(route.method === 'GET' || route.scopes.some((s) => /:write$|:advanced$/.test(s)) || route.destructive, `${id} writes without a write scope`);
    assert.doesNotMatch(route.path, /token/i, 'tokens cannot be managed through the API');
    assert.doesNotMatch(route.path, /delete-all|deleteAll/i, 'Delete all project data is not exposed');
  }
  assert.deepEqual(routes.filter((r) => r.public).map((r) => r.path), ['/openapi.json']);

  const openapi = routes.find((r) => r.path === '/openapi.json');
  const { body: spec } = await openapi.handler({});
  assert.equal(spec.openapi, '3.1.0');
  assert.equal(spec.servers[0].url, 'https://dashboard.renegaderp.net/api/v1');
  assert.equal(spec.components.securitySchemes.bearerAuth.scheme, 'bearer');
  const operations = Object.values(spec.paths).flatMap((methods) => Object.values(methods));
  assert.equal(operations.length, routes.length - 1);
  assert.equal(new Set(operations.map((op) => op.operationId)).size, operations.length, 'operationIds are unique');
  for (const op of operations) assert.ok(Array.isArray(op['x-required-scopes']));
  assert.deepEqual(spec.paths['/issues/{key}/comments'].post.requestBody.content['application/json'].schema.required, ['body', 'internal']);
  assert.ok(spec.paths['/issues/{key}/claim'].post.responses['409']);
  assert.ok(spec.paths['/issues'].post.parameters.some((p) => p.name === 'Idempotency-Key'));
});

test('migration: versions bump on every update, the change feed records deletes and unassignments, schema-qualified and non-blocking', async (t) => {
  const { PGlite } = require('../../node_modules/.cache/issue-test-tools/node_modules/@electric-sql/pglite');
  const pg = new PGlite();
  t.after(() => pg.close());
  // Minimal pre-migration tables in a non-public schema (DATABASE_URL ?schema=).
  const tables = ['Issue', 'IssueTemplate', 'Note', 'ProjectMember', 'StaffRole', 'AppSetting', 'SavedView', 'Incident', 'Release', 'PlayerReport', 'CompensationRequest', 'ScheduleCategory'];
  // These three gain "updatedAt" in this migration; the rest already have it.
  const noUpdatedAt = ['ProjectMember', 'AppSetting', 'ScheduleCategory'];
  await pg.exec(`CREATE SCHEMA tracker; SET search_path TO tracker;
    ${tables.map((name) => `CREATE TABLE "${name}" (id text PRIMARY KEY, key text, title text, "issueId" text, "parentId" text, "authorId" text, "userId" text, "parentIssueId" text${noUpdatedAt.includes(name) ? '' : ', "updatedAt" timestamp(3) DEFAULT now()'});`).join('\n')}
    CREATE TABLE "IssueAssignee" ("issueId" text, "userId" text);
    CREATE TABLE "IssueWatcher" (id text, "issueId" text, "userId" text);
    CREATE TABLE "IssueLink" (id text, "sourceId" text);
    CREATE TABLE "_IssueToScheduleCategory" ("A" text, "B" text);
    CREATE TABLE "ReleaseIssue" ("releaseId" text, "issueId" text);
    CREATE TABLE "_ReleaseToScheduleCategory" ("A" text, "B" text);
    CREATE TABLE "Notification" (id text, "issueId" text, "userId" text);
    CREATE TABLE "IssueActivity" (id text); CREATE TABLE "StaffAuditEvent" (id text); CREATE TABLE "User" (id text PRIMARY KEY);`);
  const sql = fs.readFileSync(path.join(root, 'prisma/migrations/20261128000000_rest_api/migration.sql'), 'utf8');
  await pg.exec(sql);
  await pg.exec(sql); // idempotent: safe to re-run, e.g. after `prisma db push`
  await pg.exec(`SET search_path TO public;`); // runtime queries are schema-qualified, like Prisma
  await pg.exec(`INSERT INTO tracker."Issue" (id, title) VALUES ('i1', 'A');
    INSERT INTO tracker."IssueAssignee" VALUES ('i1', 'u1');
    UPDATE tracker."Issue" SET title = 'B' WHERE id = 'i1';
    DELETE FROM tracker."IssueAssignee" WHERE "issueId" = 'i1';
    INSERT INTO tracker."Note" (id, title, "issueId", "authorId") VALUES ('n1', 'c', 'i1', 'u1'), ('n2', 'p', NULL, 'u1');
    DELETE FROM tracker."Issue" WHERE id = 'i1';`);
  const versions = (await pg.query(`SELECT version FROM tracker."Note" WHERE id = 'n1'`)).rows[0];
  assert.equal(versions.version, 1);
  await pg.exec(`UPDATE tracker."Note" SET title = 'c2' WHERE id = 'n1'; UPDATE tracker."Note" SET title = 'c3' WHERE id = 'n1';`);
  assert.equal((await pg.query(`SELECT version FROM tracker."Note" WHERE id = 'n1'`)).rows[0].version, 3);
  const events = (await pg.query(`SELECT entity, "entityId", op, "parentId", "userId" FROM tracker."ChangeEvent" ORDER BY id`)).rows.map((e) => `${e.entity}.${e.op}:${e.entityId}:${e.parentId ?? ''}:${e.userId ?? ''}`);
  assert.deepEqual(events, [
    'issue.insert:i1::', 'issue_assignee.insert:i1:i1:u1', 'issue.update:i1::', 'issue_assignee.delete:i1:i1:u1',
    'comment.insert:n1:i1:u1', 'playbook.insert:n2::u1', 'issue.delete:i1::', 'comment.update:n1:i1:u1', 'comment.update:n1:i1:u1',
  ]);

  // A broken feed must never block the write itself.
  await pg.exec(`DROP TABLE tracker."ChangeEvent";`);
  await pg.exec(`UPDATE tracker."Note" SET title = 'still saved' WHERE id = 'n1';`);
  assert.equal((await pg.query(`SELECT title FROM tracker."Note" WHERE id = 'n1'`)).rows[0].title, 'still saved');
});
