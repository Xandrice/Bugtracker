/* eslint-disable @typescript-eslint/no-require-imports -- Node test harness uses CommonJS. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { NextRequest } = require('next/server');
const { loader } = require('../issues/load-ts.cjs');

process.env.NODE_ENV = 'production';

// Everyone here has a valid session cookie; only `kept` is still on the panel.
function world({ lookupFails = false } = {}) {
  const accounts = { kept: '1001', removed: '1002' };
  const members = new Set(['1001']);
  const seen = [];
  const db = {
    account: { findFirst: async ({ where }) => {
      if (lookupFails) throw new Error('database offline');
      return accounts[where.userId] ? { providerAccountId: accounts[where.userId] } : null;
    } },
    projectMember: { findUnique: async ({ where }) => (members.has(where.discordId) ? { id: 'm1' } : null) },
    user: { updateMany: async ({ where }) => { seen.push(where.id); } },
  };
  let session = null;
  const auth = loader({
    'next-auth': { __esModule: true, default: () => ({ handlers: {}, signIn() {}, signOut() {}, auth: async () => session }) },
    'next-auth/providers/discord': { __esModule: true, default: () => ({}) },
    'next-auth/providers/credentials': { __esModule: true, default: () => ({}) },
    '@auth/prisma-adapter': { PrismaAdapter: () => ({}) },
    'src/lib/db': { db },
  })('auth.ts').auth;
  const proxy = loader({ '../auth': { proxyAuth: (handler) => handler }, 'src/lib/db': { db } })('src/proxy.ts').default;
  const visit = (path, userId) => proxy(Object.assign(new NextRequest(`https://tracker.example${path}`), { auth: userId ? { user: { id: userId } } : null }));
  return { members, seen, visit, authAs: (userId) => { session = userId ? { user: { id: userId } } : null; return auth(); } };
}

test('auth() signs out people removed from the panel, even with a valid cookie', async () => {
  const w = world();
  assert.equal((await w.authAs('kept')).user.id, 'kept');
  assert.equal(await w.authAs('removed'), null);
  assert.equal(await w.authAs('no-discord-account'), null);
  assert.equal(await w.authAs(null), null);
  assert.deepEqual(w.seen, ['kept'], 'only members count as active');
  w.members.delete('1001');
  assert.equal(await w.authAs('kept'), null, 'removal applies to the next request');
});

test('the proxy only lets current members through to private pages', async () => {
  const w = world();
  for (const path of ['/notes', '/members', '/incidents', '/boards/main', '/boards/triage']) {
    assert.equal((await w.visit(path, 'kept')).headers.get('x-middleware-next'), '1', path);
    for (const userId of ['removed', null]) {
      const response = await w.visit(path, userId);
      assert.equal(response.status, 307, `${path} as ${userId}`);
      assert.equal(new URL(response.headers.get('location')).pathname, '/api/auth/signin');
    }
  }
  assert.equal((await w.visit('/api/logs/export', 'removed')).status, 401);
  assert.equal((await w.visit('/issues', 'removed')).headers.get('x-middleware-next'), '1', 'public pages stay public');
});

test('an auth error object without a user is not a sign-in', async () => {
  const proxy = loader({ '../auth': { proxyAuth: (handler) => handler }, 'src/lib/db': { db: {} } })('src/proxy.ts').default;
  const request = Object.assign(new NextRequest('https://tracker.example/notes'), { auth: { message: 'There was a problem with the server configuration.' } });
  assert.equal((await proxy(request)).status, 307);
});

test('a failed membership lookup never lets a request through', async () => {
  const w = world({ lookupFails: true });
  await assert.rejects(w.authAs('kept'), /database offline/);
  await assert.rejects(w.visit('/notes', 'kept'), /database offline/);
});
