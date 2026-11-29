/* eslint-disable @typescript-eslint/no-require-imports -- Node test harness uses CommonJS. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createWorld } = require('./harness.cjs');

process.env.NODE_ENV = 'production';

// ---------- authentication ----------

test('authentication: header required, bad and expired tokens refused', async () => {
  const world = createWorld();
  assert.equal((await world.request('GET', '/me')).status, 401);
  const wrong = await world.request('GET', '/me', { token: 'rops_' + 'x'.repeat(43) });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.json.error.code, 'invalid_token');
  assert.deepEqual(Object.keys(wrong.json.error).sort(), ['code', 'details', 'message'], 'one error shape');
  const { secret } = world.addToken({ expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await world.request('GET', '/me', { token: secret })).json.error.code, 'token_expired');
});

test('authentication: a valid token acts as its member', async () => {
  const world = createWorld();
  const { secret } = world.addToken();
  const me = await world.request('GET', '/me', { token: secret });
  assert.equal(me.status, 200);
  assert.equal(me.json.member.id, 'u-phoenix');
  assert.equal(me.json.role, 'Admin');
  assert.equal(me.headers.get('x-ratelimit-limit'), '120');
  assert.equal(JSON.stringify(me.json).includes(secret), false, 'the secret is never echoed');
});

test('HTTPS only, and tokens in URLs are refused and revoked', async () => {
  const world = createWorld();
  const { secret, token } = world.addToken();
  const plain = await world.request('GET', '/me', { token: secret, base: 'http://dashboard.renegaderp.net' });
  assert.equal(plain.status, 403);
  assert.equal(plain.json.error.code, 'https_required');

  const leaked = await world.request('GET', `/me?access_token=${secret}`);
  assert.equal(leaked.status, 400);
  assert.equal(leaked.json.error.code, 'token_in_url');
  assert.ok(token.revokedAt, 'a token sent in a URL is revoked');
  assert.equal(token.revokedReason, 'EXPOSED_IN_URL');
  assert.equal((await world.request('GET', '/me', { token: secret })).json.error.code, 'token_revoked');
});

test('tokens are stored only as hashes', async () => {
  const world = createWorld();
  const { secret, token } = world.addToken();
  assert.match(secret, /^rops_[A-Za-z0-9_-]{43}$/);
  assert.notEqual(token.tokenHash, secret);
  assert.equal(token.tokenHash, world.tokens.hashApiToken(secret));
  assert.equal(JSON.stringify(world.state.tokens).includes(secret), false);
});

// ---------- revocation, removal and role changes ----------

test('revocation takes effect on the next request', async () => {
  const world = createWorld();
  const { secret, token } = world.addToken();
  assert.equal((await world.request('GET', '/me', { token: secret })).status, 200);
  token.revokedAt = new Date();
  const after = await world.request('GET', '/me', { token: secret });
  assert.equal(after.status, 401);
  assert.equal(after.json.error.code, 'token_revoked');
});

test('removing the member revokes the token immediately', async () => {
  const world = createWorld();
  const { secret, token } = world.addToken();
  world.state.members = world.state.members.filter((m) => m.id !== 'm-phoenix');
  const response = await world.request('GET', '/me', { token: secret });
  assert.equal(response.status, 401);
  assert.equal(response.json.error.code, 'member_removed');
  assert.equal(token.revokedReason, 'MEMBER_REMOVED');
  // Re-adding the member does not bring the revoked token back.
  world.state.members.push({ id: 'm-phoenix', discordId: '1001', role: 'Admin', staffRole: null, staffPermissionOverrides: null });
  assert.equal((await world.request('GET', '/me', { token: secret })).json.error.code, 'token_revoked');
});

test('role changes take effect immediately: roles not allowed tokens are refused', async () => {
  const world = createWorld();
  const { secret } = world.addToken();
  world.state.members.find((m) => m.id === 'm-phoenix').role = 'Developer';
  const refused = await world.request('GET', '/me', { token: secret });
  assert.equal(refused.status, 403);
  assert.equal(refused.json.error.code, 'role_not_allowed');
  // The Owner can allow more roles.
  world.state.settings.push({ key: 'api.tokenRoles', value: JSON.stringify(['Owner', 'Admin', 'Developer']) });
  const allowed = await world.request('GET', '/me', { token: secret });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.json.role, 'Developer');
});

// ---------- scopes and role permissions ----------

test('scope enforcement: missing scope is 403 insufficient_scope', async () => {
  const world = createWorld();
  const { secret } = world.addToken({ scopes: ['issues:read'] });
  assert.equal((await world.request('GET', '/issues/abc12345/comments', { token: secret })).status, 200);
  const write = await world.request('POST', '/issues/abc12345/comments', { token: secret, body: { body: 'hi', internal: true } });
  assert.equal(write.status, 403);
  assert.equal(write.json.error.code, 'insufficient_scope');
  assert.deepEqual(write.json.error.details.required, ['issues:write']);
  assert.equal(world.actions.calls.length, 0, 'the action never ran');
});

test('scope enforcement: deletes need the separate delete scope', async () => {
  const world = createWorld();
  const { secret } = world.addToken({ scopes: ['issues:read', 'issues:write'] });
  const refused = await world.request('DELETE', '/issues/abc12345', { token: secret });
  assert.equal(refused.status, 403);
  assert.deepEqual(refused.json.error.details.required, ['delete']);
  const { secret: withDelete } = world.addToken({ scopes: ['issues:read', 'issues:write', 'delete'] });
  assert.equal((await world.request('DELETE', '/issues/abc12345', { token: withDelete })).status, 204);
});

test('role permissions are checked server side like the UI (a Member cannot assign)', async () => {
  const world = createWorld();
  world.state.settings.push({ key: 'api.tokenRoles', value: JSON.stringify(['Admin', 'Member']) });
  const { secret } = world.addToken({ userId: 'u-other' });
  const response = await world.request('POST', '/issues/abc12345/claim', { token: secret });
  assert.equal(response.status, 403);
  assert.equal(response.json.error.code, 'forbidden');
});

test('scopes narrow staff permissions: a token never exceeds its member and loses unticked powers', async () => {
  const world = createWorld();
  const full = { players: { view: true, manage: true }, vehicles: { view: true, manage: true }, economy: { view: true }, schema: { refresh: true }, logs: { view: true, advanced: true } };
  const context = { userId: 'u', role: 'Admin', isAdminLike: true, staffRole: null, staffPermissions: full, hasStaffPermissionOverrides: false };
  const narrowed = world.permissions.applyApiScopes(context, new Set(['staff:read', 'logs:read']));
  assert.deepEqual(narrowed.staffPermissions, { players: { view: true, manage: false }, vehicles: { view: true, manage: false }, economy: { view: true }, schema: { refresh: false }, logs: { view: true, advanced: false } });
  const none = { ...context, staffPermissions: { players: { view: false, manage: false }, vehicles: { view: false, manage: false }, economy: { view: false }, schema: { refresh: false }, logs: { view: false, advanced: false } } };
  const all = new Set(['staff:read', 'staff:write', 'players:write', 'vehicles:write', 'logs:read', 'logs:advanced']);
  assert.deepEqual(world.permissions.applyApiScopes(none, all).staffPermissions, none.staffPermissions, 'scopes cannot add permissions');
});

test('inside an API request the dev auto-admin shortcut never applies', async () => {
  const world = createWorld();
  process.env.NODE_ENV = 'development';
  try {
    const ctx = { tokenId: 't', tokenName: 'x', userId: 'u-other', scopes: new Set(), via: 'API (x)', created: [], expectedVersion: null, versionConflict: false };
    const perms = await world.context.runWithApiContext(ctx, () => world.permissions.getPermissionContext('u-other'));
    assert.equal(perms.role, 'Member', 'real role, not the dev Admin');
  } finally {
    process.env.NODE_ENV = 'production';
  }
});

// ---------- claim ----------

test('claim assigns an unassigned issue to me', async () => {
  const world = createWorld();
  const { secret } = world.addToken();
  const response = await world.request('POST', '/issues/abc12345/claim', { token: secret });
  assert.equal(response.status, 200);
  assert.equal(response.json.claimed, true);
  assert.deepEqual(world.state.issues[0].assignees, ['u-phoenix']);
  assert.equal(world.state.audit.at(-1).route, 'POST /issues/{key}/claim');
  assert.equal(world.state.audit.at(-1).tokenName, 'Bot Office');
});

test('claim conflicts: already assigned is 409 already_assigned', async () => {
  const world = createWorld();
  world.state.issues[0].assignees = ['u-other'];
  const { secret } = world.addToken();
  const response = await world.request('POST', '/issues/abc12345/claim', { token: secret });
  assert.equal(response.status, 409);
  assert.equal(response.json.error.code, 'already_assigned');
  assert.equal(response.json.error.details.assignees[0].id, 'u-other');
  assert.equal(world.actions.calls.filter((c) => c.name === 'updateIssueAssignees').length, 0);
});

test('claim conflicts: losing a race to another claim is 409, not an overwrite', async () => {
  const world = createWorld();
  const { secret } = world.addToken();
  // Someone else claims between our read and our write.
  world.actions.beforeAssign = async (issue) => {
    world.actions.beforeAssign = null;
    issue.assignees = ['u-other'];
    issue.version += 1;
  };
  const response = await world.request('POST', '/issues/abc12345/claim', { token: secret });
  assert.equal(response.status, 409);
  assert.equal(response.json.error.code, 'already_assigned');
  assert.deepEqual(world.state.issues[0].assignees, ['u-other'], 'the other claim stands');
});

test('claiming an issue I already hold alone is idempotent', async () => {
  const world = createWorld();
  world.state.issues[0].assignees = ['u-phoenix'];
  const { secret } = world.addToken();
  const response = await world.request('POST', '/issues/abc12345/claim', { token: secret });
  assert.equal(response.status, 200);
  assert.equal(response.json.alreadyYours, true);
});

// ---------- internal comment flag ----------

test('comments require an explicit boolean internal flag', async () => {
  const world = createWorld();
  const { secret } = world.addToken();
  const missing = await world.request('POST', '/issues/abc12345/comments', { token: secret, body: { body: 'Looking into it' } });
  assert.equal(missing.status, 400);
  assert.equal(missing.json.error.details.fields['body.internal'], 'Required.');
  const stringy = await world.request('POST', '/issues/abc12345/comments', { token: secret, body: { body: 'Looking into it', internal: 'false' } });
  assert.equal(stringy.status, 400);
  assert.equal(world.actions.calls.length, 0, 'nothing was posted');
});

test('internal true stays internal; internal false is a public (Discord) comment', async () => {
  const world = createWorld();
  const { secret } = world.addToken();
  const internal = await world.request('POST', '/issues/abc12345/comments', { token: secret, body: { body: 'Staff note', internal: true } });
  assert.equal(internal.status, 201);
  assert.equal(internal.json.internal, true);
  assert.equal(world.actions.calls[0].internal, 'true');
  const external = await world.request('POST', '/issues/abc12345/comments', { token: secret, body: { body: 'Fixed in next restart', internal: false } });
  assert.equal(external.status, 201);
  assert.equal(external.json.internal, false);
  assert.equal(world.actions.calls[1].internal, 'false');
});

// ---------- versions, idempotency, rate limits ----------

test('edits with a stale version get 409 version_conflict and do not run', async () => {
  const world = createWorld();
  const { secret } = world.addToken();
  const stale = await world.request('PATCH', '/issues/abc12345', { token: secret, body: { version: 2, title: 'New title' } });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.error.code, 'version_conflict');
  assert.equal(world.actions.calls.length, 0);
  const missing = await world.request('PATCH', '/issues/abc12345', { token: secret, body: { title: 'New title' } });
  assert.equal(missing.status, 400, 'version is required');
});

test('Idempotency-Key replays the first response and never posts twice', async () => {
  const world = createWorld();
  const { secret } = world.addToken();
  const headers = { 'idempotency-key': 'comment-42' };
  const first = await world.request('POST', '/issues/abc12345/comments', { token: secret, headers, body: { body: 'Once', internal: true } });
  const second = await world.request('POST', '/issues/abc12345/comments', { token: secret, headers, body: { body: 'Once', internal: true } });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(second.headers.get('idempotent-replayed'), 'true');
  assert.deepEqual(second.json, first.json);
  assert.equal(world.actions.calls.filter((c) => c.name === 'createTeamNote').length, 1);
  const reused = await world.request('POST', '/issues/abc12345/comments', { token: secret, headers, body: { body: 'Different', internal: true } });
  assert.equal(reused.status, 422);
  assert.equal(reused.json.error.code, 'idempotency_key_reused');
});

test('rate limit: 120 requests per minute, then 429 with Retry-After', async () => {
  const world = createWorld();
  const { secret } = world.addToken();
  let last;
  for (let i = 0; i < 121; i += 1) last = await world.request('GET', '/me', { token: secret });
  assert.equal(last.status, 429);
  assert.equal(last.json.error.code, 'rate_limited');
  const retry = Number(last.headers.get('retry-after'));
  assert.ok(retry >= 1 && retry <= 60);
});

test('every write is audited with the token name, including refused ones', async () => {
  const world = createWorld();
  const { secret } = world.addToken({ scopes: ['issues:read'] });
  await world.request('POST', '/issues/abc12345/comments', { token: secret, body: { body: 'x', internal: true } });
  assert.deepEqual({ ...world.state.audit.at(-1), path: undefined }, { tokenId: 't1', tokenName: 'Bot Office', userId: 'u-phoenix', method: 'POST', route: 'POST /issues/{key}/comments', path: undefined, targetType: null, targetId: null, status: 403, errorCode: 'insufficient_scope' });
});

test('unknown routes and methods use the error shape', async () => {
  const world = createWorld();
  const { secret } = world.addToken();
  const missing = await world.request('GET', '/nope', { token: secret });
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error.code, 'route_not_found');
  const method = await world.request('PUT', '/me', { token: secret });
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('allow'), 'GET');
});
