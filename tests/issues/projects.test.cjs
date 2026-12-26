/* eslint-disable @typescript-eslint/no-require-imports -- Node test harness uses CommonJS. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loader } = require('./load-ts.cjs');

const load = loader();
const { describeDue } = load('src/lib/issue-due.ts');
const { slugifyProjectName, parseProjectInput, PROJECT_COLORS } = load('src/lib/projects.ts');

test('due labels use calendar days, whatever the time zone', () => {
  const today = '2026-12-26';
  assert.equal(describeDue(null, today), null);
  assert.deepEqual(describeDue('2026-12-25', today), { label: 'Yesterday', tone: 'overdue' });
  assert.deepEqual(describeDue('2026-12-26', today), { label: 'Today', tone: 'today' });
  assert.deepEqual(describeDue('2026-12-27', today), { label: 'Tomorrow', tone: 'normal' });
  assert.equal(describeDue('2026-12-30', today).label, 'Wed');
  assert.equal(describeDue('2026-12-20', today).label, 'Dec 20');
  assert.equal(describeDue('2027-01-09', today).label, 'Jan 9, 2027');
  assert.equal(describeDue('2026-12-20', today, true).tone, 'normal', 'A finished issue is never overdue');
});

test('project slugs are URL-safe and never empty', () => {
  assert.equal(slugifyProjectName('Vehicles & Garages'), 'vehicles-garages');
  assert.equal(slugifyProjectName('  Économie v2! '), 'economie-v2');
  assert.equal(slugifyProjectName('警察'), 'project');
  assert.match(slugifyProjectName('a '.repeat(80)), /^[a-z0-9-]{1,48}$/);
});

test('project input is trimmed and limited to the offered colours and icons', () => {
  const input = { name: ' Garage ', description: ' ', color: PROJECT_COLORS[0].value, icon: 'car' };
  assert.deepEqual(parseProjectInput(input), { data: { name: 'Garage', description: null, color: PROJECT_COLORS[0].value, icon: 'car' } });
  for (const bad of [{ name: ' ' }, { name: 'x'.repeat(61) }, { description: 'x'.repeat(501) }, { color: 'red' }, { icon: 'script' }])
    assert.ok(parseProjectInput({ ...input, ...bad }).error, JSON.stringify(bad).slice(0, 40));
});
