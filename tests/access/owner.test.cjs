/* eslint-disable @typescript-eslint/no-require-imports -- Node test harness uses CommonJS. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loader } = require('../issues/load-ts.cjs');

process.env.NODE_ENV = 'production';

const NOT_ALLOWED = /do not have permission to give or take away the Owner role/;
const LAST_OWNER = /last Owner/;

function world(roles) {
  const staffRoles = ['Owner', 'Admin', 'Member'].map((name) => ({ id: `sr-${name}`, name, baseRole: name }));
  // Each member's id doubles as their Discord and user id.
  const members = Object.entries(roles).map(([id, role]) => ({ id, discordId: id, role, staffRoleId: `sr-${role}` }));
  const withRole = (member) => member && { ...member, staffPermissionOverrides: null, staffRole: staffRoles.find((r) => r.id === member.staffRoleId) ?? null };
  const find = (rows, where) => rows.find((row) => Object.entries(where).every(([key, value]) => row[key] === value));
  const patch = (row, data) => Object.assign(row, Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)));
  const db = {
    account: { findFirst: async ({ where }) => ({ providerAccountId: where.userId }) },
    projectMember: {
      findUnique: async ({ where }) => withRole(find(members, where)) ?? null,
      findMany: async () => members.map(withRole),
      create: async ({ data }) => { members.push({ id: data.discordId, ...data }); },
      update: async ({ where, data }) => patch(find(members, where), data),
      updateMany: async ({ where, data }) => { members.filter((m) => m.staffRoleId === where.staffRoleId).forEach((m) => patch(m, data)); },
      delete: async ({ where }) => { members.splice(members.indexOf(find(members, where)), 1); },
    },
    staffRole: {
      findUnique: async ({ where }) => {
        const role = find(staffRoles, where);
        return role ? { ...role, members: members.filter((m) => m.staffRoleId === role.id).map(({ id }) => ({ id })) } : null;
      },
      create: async ({ data }) => { staffRoles.push({ id: `sr-${data.name}`, ...data }); },
      update: async ({ where, data }) => patch(find(staffRoles, where), data),
    },
  };
  let actor;
  const actions = loader({
    'src/lib/db': { db }, '@/lib/db': { db },
    '@/../auth': { auth: async () => ({ user: { id: actor } }) },
    'next/cache': { revalidatePath: () => {} },
    '@/lib/member-profiles': { syncProjectMemberProfileByDiscordId: async () => {} },
  })('src/app/actions.ts');
  const form = (fields) => { const data = new FormData(); for (const [key, value] of Object.entries(fields)) data.set(key, value); return data; };
  return {
    role: (id) => withRole(find(members, { id }))?.staffRole?.baseRole ?? null,
    as: (id) => {
      const run = (fn) => { actor = id; return fn(); };
      return {
        assign: (memberId, role) => run(() => actions.assignMemberStaffRoleAction(form({ memberId, staffRoleId: `sr-${role}` }))),
        change: (memberId, role) => run(() => actions.updateProjectMemberRole(memberId, role)),
        remove: (memberId) => run(() => actions.removeProjectMember(memberId)),
        add: (discordId, role) => run(() => actions.addProjectMember(form({ discordId, role }))),
        createRole: (name, baseRole) => run(() => actions.createStaffRoleAction(form({ name, baseRole }))),
        rebase: (role, baseRole) => run(() => actions.updateStaffRoleBaseRoleAction(form({ roleId: `sr-${role}`, baseRole }))),
      };
    },
  };
}

test('an Admin cannot create, become or remove an Owner by any route', async () => {
  const w = world({ boss: 'Owner', admin: 'Admin', member: 'Member' });
  const admin = w.as('admin');
  for (const attempt of [
    () => admin.assign('admin', 'Owner'),
    () => admin.assign('member', 'Owner'),
    () => admin.assign('boss', 'Member'),
    () => admin.change('admin', 'Owner'),
    () => admin.change('boss', 'Member'),
    () => admin.remove('boss'),
    () => admin.add('friend', 'Owner'),
    () => admin.createRole('Shadow owner', 'Owner'),
    () => admin.rebase('Admin', 'Owner'),
    () => admin.rebase('Member', 'Owner'),
    () => admin.rebase('Owner', 'Member'),
  ]) await assert.rejects(attempt, NOT_ALLOWED);
  assert.deepEqual(['boss', 'admin', 'member', 'friend'].map(w.role), ['Owner', 'Admin', 'Member', null]);
});

test('an Admin can still manage everyone else', async () => {
  const w = world({ boss: 'Owner', admin: 'Admin', member: 'Member' });
  const admin = w.as('admin');
  await admin.assign('member', 'Admin');
  assert.equal(w.role('member'), 'Admin');
  await admin.change('member', 'Member');
  assert.equal(w.role('member'), 'Member');
  await admin.add('friend', 'Member');
  await admin.remove('member');
  assert.deepEqual(['member', 'friend'].map(w.role), [null, 'Member']);
});

test('an Owner can hand the role over, but the last one cannot give it up', async () => {
  const w = world({ boss: 'Owner', admin: 'Admin' });
  const boss = w.as('boss');
  for (const attempt of [() => boss.assign('boss', 'Admin'), () => boss.change('boss', 'Member'), () => boss.remove('boss'), () => boss.rebase('Owner', 'Admin')]) {
    await assert.rejects(attempt, LAST_OWNER);
  }
  await boss.assign('admin', 'Owner');
  await boss.assign('boss', 'Member');
  assert.deepEqual(['boss', 'admin'].map(w.role), ['Member', 'Owner']);
});

test('a project without an Owner lets an Admin appoint the first, and only the first', async () => {
  const w = world({ admin: 'Admin', other: 'Admin' });
  await w.as('admin').assign('admin', 'Owner');
  assert.equal(w.role('admin'), 'Owner');
  await assert.rejects(w.as('other').assign('other', 'Owner'), NOT_ALLOWED);
});

test('members without a managing role are still refused outright', async () => {
  const w = world({ member: 'Member' });
  await assert.rejects(w.as('member').assign('member', 'Owner'), /permission to perform this action/);
});

test('the REST API reports these refusals as 403 and 422', async () => {
  const { actionError } = loader({ '@/lib/db': { db: {} } })('src/lib/api/bridge.ts');
  assert.equal(actionError('You do not have permission to give or take away the Owner role. Only an Owner can.').status, 403);
  assert.equal(actionError('This is the last Owner. Appoint another Owner first.').status, 422);
});
