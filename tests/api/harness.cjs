/* eslint-disable @typescript-eslint/no-require-imports -- Node test harness uses CommonJS. */
// In-memory stand-ins for the database and server actions, so the REST API's
// authentication, scope and permission logic runs for real without a database.
const { Prisma } = require('@prisma/client');
const { loader } = require('../issues/load-ts.cjs');

const BASE = 'https://dashboard.renegaderp.net';

function duplicate() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test', meta: { target: ['key'] } });
}

function matches(row, where = {}) {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return value.some((clause) => matches(row, clause));
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('in' in value) return value.in.includes(row[key]);
      if ('gt' in value) return row[key] > value.gt;
      if ('lt' in value) return row[key] < value.lt;
      return true;
    }
    return row[key] === value;
  });
}

function createWorld() {
  const state = {
    users: [
      { id: 'u-phoenix', name: 'Phoenix', email: 'phoenix@example.test', image: null },
      { id: 'u-dev', name: 'Dev', email: 'dev@example.test', image: null },
      { id: 'u-other', name: 'Other', email: 'other@example.test', image: null },
    ],
    accounts: [
      { userId: 'u-phoenix', provider: 'discord', providerAccountId: '1001' },
      { userId: 'u-dev', provider: 'discord', providerAccountId: '1002' },
      { userId: 'u-other', provider: 'discord', providerAccountId: '1003' },
    ],
    members: [
      { id: 'm-phoenix', discordId: '1001', role: 'Admin', staffRoleId: null, staffPermissionOverrides: null, staffRole: null },
      { id: 'm-dev', discordId: '1002', role: 'Developer', staffRoleId: null, staffPermissionOverrides: null, staffRole: null },
      { id: 'm-other', discordId: '1003', role: 'Member', staffRoleId: null, staffPermissionOverrides: null, staffRole: null },
    ],
    settings: [],
    tokens: [],
    rate: new Map(),
    idempotency: [],
    audit: [],
    issues: [
      { id: 'i1', publicKey: 'abc12345', title: 'Bank robbery desync', status: 'OPEN', type: 'BUG', priority: 'HIGH', severity: 'MAJOR', parentIssueId: null, version: 3, updatedAt: new Date('2026-11-01T00:00:00Z'), createdAt: new Date('2026-10-01T00:00:00Z'), discordThreadId: null, assignees: [] },
    ],
    notes: [],
  };

  const userById = (id) => state.users.find((u) => u.id === id);
  const issueShape = (issue) => ({ ...issue, parentIssue: null, categories: [], _count: { subtasks: 0 }, assignees: issue.assignees.map((userId) => ({ user: { ...userById(userId), email: undefined } })) });

  const db = {
    apiToken: {
      findUnique: async ({ where, include }) => {
        const token = state.tokens.find((t) => (where.tokenHash ? t.tokenHash === where.tokenHash : t.id === where.id));
        if (!token) return null;
        return include?.user ? { ...token, user: userById(token.userId) } : { ...token };
      },
      findUniqueOrThrow: async ({ where }) => {
        const token = state.tokens.find((t) => t.id === where.id);
        if (!token) throw new Error('not found');
        return { ...token };
      },
      updateMany: async ({ where, data }) => {
        const rows = state.tokens.filter((t) => matches(t, where));
        rows.forEach((row) => Object.assign(row, data));
        return { count: rows.length };
      },
      update: async ({ where, data }) => Object.assign(state.tokens.find((t) => t.id === where.id), data),
    },
    account: { findFirst: async ({ where }) => state.accounts.find((a) => matches(a, where)) ?? null },
    projectMember: {
      findUnique: async ({ where }) => {
        const member = state.members.find((m) => (where.discordId ? m.discordId === where.discordId : m.id === where.id));
        return member ? { ...member } : null;
      },
    },
    appSetting: { findUnique: async ({ where }) => state.settings.find((s) => s.key === where.key) ?? null },
    apiRateLimit: {
      upsert: async ({ where }) => {
        const key = `${where.tokenId_windowStart.tokenId}|${where.tokenId_windowStart.windowStart.toISOString()}`;
        state.rate.set(key, (state.rate.get(key) ?? 0) + 1);
        return { count: state.rate.get(key) };
      },
      update: async () => { throw new Error('unused'); },
      deleteMany: async () => ({ count: 0 }),
    },
    apiIdempotencyKey: {
      create: async ({ data }) => {
        if (state.idempotency.some((row) => row.tokenId === data.tokenId && row.key === data.key)) throw duplicate();
        state.idempotency.push({ ...data, statusCode: null, responseBody: null });
      },
      findUnique: async ({ where }) => state.idempotency.find((row) => row.tokenId === where.tokenId_key.tokenId && row.key === where.tokenId_key.key) ?? null,
      update: async ({ where, data }) => Object.assign(state.idempotency.find((row) => row.tokenId === where.tokenId_key.tokenId && row.key === where.tokenId_key.key), data),
      deleteMany: async ({ where }) => { state.idempotency = state.idempotency.filter((row) => !(row.tokenId === where.tokenId && row.key === where.key)); return { count: 1 }; },
    },
    apiAuditEvent: { create: async ({ data }) => { state.audit.push(data); return data; } },
    changeEvent: { deleteMany: async () => ({ count: 0 }) },
    issue: {
      findFirst: async ({ where }) => {
        const issue = state.issues.find((i) => where.OR.some((clause) => matches(i, clause)));
        return issue ? { id: issue.id, publicKey: issue.publicKey, version: issue.version, parentIssueId: issue.parentIssueId, status: issue.status } : null;
      },
      findUnique: async ({ where }) => {
        const issue = state.issues.find((i) => i.id === where.id);
        return issue ? issueShape(issue) : null;
      },
      findUniqueOrThrow: async ({ where }) => {
        const issue = state.issues.find((i) => i.id === where.id);
        if (!issue) throw new Error('not found');
        return { id: issue.id, publicKey: issue.publicKey, discordThreadId: issue.discordThreadId };
      },
    },
    issueAssignee: {
      findMany: async ({ where }) => state.issues.find((i) => i.id === where.issueId).assignees.map((userId) => ({ user: userById(userId) })),
    },
    note: {
      findUniqueOrThrow: async ({ where }) => {
        const note = state.notes.find((n) => n.id === where.id);
        return { ...note, author: userById(note.authorId) };
      },
    },
  };

  const calls = [];
  const load = loader({
    'src/lib/db': { db },
    '@/lib/db': { db },
    '@/lib/discord': { getAppBaseUrl: () => BASE, sendDiscordDM: async () => {} },
    '@/lib/issue-comments': { loadIssueComments: async () => ({ notes: [] }) },
    '@/lib/issue-backlog': { ensureMissingBacklogRanks: async () => {} },
    '@/lib/issue-templates': { issueFormPrefillFromTemplate: () => ({}) },
    '@/lib/staff': { getStaffUsers: async () => [] },
    '@/app/staff-actions': { deleteSavedView: async () => {}, globalSearch: async () => ({}), saveSavedView: async () => ({}) },
    '@/app/issues/discord-actions': { retryDiscordComment: async () => {}, startIssueDiscordThread: async () => {} },
    '@/app/roadmap/schedule-actions': { saveTaskSchedule: async () => ({ ok: true }) },
  });
  const context = load('src/lib/api/context.ts');
  const permissions = load('src/lib/permissions.ts');

  // Server-action doubles. They run the real permission lookup, like the real actions.
  const actions = {
    calls,
    async updateIssueAssignees(issueId, assigneeIds) {
      calls.push({ name: 'updateIssueAssignees', issueId, assigneeIds });
      const api = context.getApiContext();
      const perms = await permissions.getPermissionContext(api.userId);
      if (!permissions.canAssignIssues(perms)) return { error: 'You do not have permission to assign issues.' };
      const issue = state.issues.find((i) => i.id === issueId);
      if (actions.beforeAssign) await actions.beforeAssign(issue);
      // Mirror the db extension's guarded update: a stale version fails the write.
      if (api.expectedVersion && api.expectedVersion.id === issueId && api.expectedVersion.version !== issue.version) {
        api.versionConflict = true;
        return { error: 'Could not save this issue. Refresh and try again.' };
      }
      issue.assignees = assigneeIds;
      issue.version += 1;
      return { issue };
    },
    async createTeamNote(form) {
      calls.push({ name: 'createTeamNote', internal: form.get('internal'), content: form.get('content'), issueId: form.get('issueId') });
      const api = context.getApiContext();
      const note = { id: `n${state.notes.length + 1}`, content: form.get('content'), internal: form.get('internal') === 'true', source: 'APP', discordSyncStatus: 'NONE', discordMessageId: null, discordAuthorTag: null, discordDelivery: null, createdAt: new Date(), updatedAt: new Date(), version: 1, authorId: api.userId };
      state.notes.push(note);
      api.created.push({ model: 'Note', id: note.id });
    },
    async updateIssue(issueId) {
      calls.push({ name: 'updateIssue', issueId });
      return { issue: {} };
    },
    async deleteIssue() { calls.push({ name: 'deleteIssue' }); },
  };
  const noop = async () => {};
  const actionModule = new Proxy(actions, { get: (target, key) => (key in target ? target[key] : noop) });

  function loadApi() {
    const l = loader({
      'src/lib/db': { db }, '@/lib/db': { db },
      '@/lib/discord': { getAppBaseUrl: () => BASE },
      '@/lib/issue-comments': { loadIssueComments: async () => ({ notes: [] }) },
      '@/lib/issue-backlog': { ensureMissingBacklogRanks: async () => {} },
      '@/lib/issue-templates': { issueFormPrefillFromTemplate: () => ({}) },
      '@/lib/staff': { getStaffUsers: async () => [] },
      '@/lib/issue-template-store': { ensureDefaultIssueTemplates: async () => {} },
      '@/app/actions': actionModule,
      '@/app/staff-actions': { deleteSavedView: noop, globalSearch: noop, saveSavedView: noop },
      '@/app/issues/discord-actions': { retryDiscordComment: noop, startIssueDiscordThread: noop },
      '@/app/roadmap/schedule-actions': { saveTaskSchedule: async () => ({ ok: true }) },
      // Share one context and permission module with the action doubles above.
      'src/lib/api/context': context, '@/lib/api/context': context, './context': context, '../context': context,
      'src/lib/permissions': permissions, '@/lib/permissions': permissions,
    });
    const { handleApiRequest } = l('src/lib/api/handler.ts');
    const { issueRoutes } = l('src/lib/api/routes/issues.ts');
    const { coreRoutes } = l('src/lib/api/routes/core.ts');
    const tokens = l('src/lib/api/tokens.ts');
    const routes = [...coreRoutes, ...issueRoutes];
    return { handleApiRequest, routes, tokens };
  }

  const api = loadApi();

  function addToken({ userId = 'u-phoenix', scopes = ['issues:read', 'issues:write'], expiresAt = new Date(Date.now() + 86400000), name = 'Bot Office', revokedAt = null } = {}) {
    const secret = api.tokens.generateApiToken();
    const token = { id: `t${state.tokens.length + 1}`, userId, name, tokenHash: api.tokens.hashApiToken(secret), tokenPrefix: secret.slice(0, 11), scopes, expiresAt, lastUsedAt: null, revokedAt, revokedReason: null, createdAt: new Date() };
    state.tokens.push(token);
    return { secret, token };
  }

  async function request(method, path, { token, body, headers = {}, base = BASE } = {}) {
    const init = { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } };
    if (body !== undefined) {
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
      init.headers['content-type'] = 'application/json';
    }
    const response = await api.handleApiRequest(new Request(`${base}/api/v1${path}`, init), api.routes);
    const text = await response.text();
    return { status: response.status, headers: response.headers, json: text ? JSON.parse(text) : null };
  }

  return { state, db, actions, context, permissions, addToken, request, ...api };
}

module.exports = { createWorld, BASE };
