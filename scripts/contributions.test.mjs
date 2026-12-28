import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectRecent, fetchMergedPullRequests, fetchMergedTotals, validateContributions } from './contributions.mjs';

const item = number => ({ number, pull_request: { url: 'x' } });
const reply = (items, total = items.length, extra = {}) => async () => ({
  ok: true, status: 200, json: async () => ({ total_count: total, incomplete_results: false, items, ...extra }),
});
const base = { login: 'octocat', repository: 'acme/widget', token: 't' };

test('returns the merged pull requests ascending and unique', async () => {
  const prs = await fetchMergedPullRequests({ ...base, request: reply([item(9), item(2), item(2), item(5)], 3) });
  assert.deepEqual(prs, [2, 5, 9]);
});

test('follows pagination until the reported total is complete', async () => {
  const pages = [Array.from({ length: 100 }, (_, i) => item(i + 1)), [item(101), item(102)]];
  let call = 0;
  const prs = await fetchMergedPullRequests({ ...base, request: async () => reply(pages[call++], 102)() });
  assert.equal(prs.length, 102);
  assert.equal(call, 2);
});

test('rejects an incomplete or malformed response without returning data', async () => {
  await assert.rejects(fetchMergedPullRequests({ ...base, request: reply([item(1)], 2) }), /expected 2 pull requests/);
  await assert.rejects(fetchMergedPullRequests({ ...base, request: reply([item(1)], 1, { incomplete_results: true }) }), /complete/);
  await assert.rejects(fetchMergedPullRequests({ ...base, request: reply([{ number: 1 }]) }), /not a pull request/);
  await assert.rejects(fetchMergedPullRequests({ ...base, request: async () => ({ ok: false, status: 403 }) }), /HTTP 403/);
});

test('requires a token, a login and a repository', async () => {
  await assert.rejects(fetchMergedPullRequests({ ...base, token: '' }), /GITHUB_TOKEN/);
  await assert.rejects(fetchMergedPullRequests({ ...base, login: '-bad' }), /login/);
  await assert.rejects(fetchMergedPullRequests({ ...base, repository: 'nope' }), /repository/);
});

test('validates saved snapshots', () => {
  const good = { schemaVersion: 1, login: 'octocat', updatedAt: '2026-11-20T10:00:00.000Z', repositories: { 'acme/widget': [1, 4] } };
  assert.equal(validateContributions(good), good);
  assert.throws(() => validateContributions({ ...good, repositories: { 'acme/widget': [4, 1] } }), /ascending/);
  assert.throws(() => validateContributions({ ...good, schemaVersion: 2 }), /schema/);
});

test('totals count the merged pull requests and the distinct repositories they are in', async () => {
  const pr = repo => ({ number: 1, pull_request: { url: 'x' }, repository_url: 'https://api.github.com/repos/' + repo });
  const totals = await fetchMergedTotals({ login: 'octocat', token: 't', request: reply([pr('a/x'), pr('a/x'), pr('b/y')]) });
  assert.deepEqual(totals, { pullRequests: 3, repositories: 2 });
  // more results than search can list: the pull request total stays exact, the repository count is what was listed
  const capped = await fetchMergedTotals({ login: 'octocat', token: 't', request: reply([pr('a/x')], 1500) });
  assert.deepEqual(capped, { pullRequests: 1500, repositories: 1 });
  await assert.rejects(fetchMergedTotals({ login: 'octocat', token: 't', request: reply([{ pull_request: {} }]) }), /not a pull request/);
});

test('validates the optional totals in a snapshot', () => {
  const good = { schemaVersion: 1, login: 'octocat', updatedAt: '2026-11-20T10:00:00.000Z', repositories: {} };
  assert.equal(validateContributions({ ...good, totals: { pullRequests: 200, repositories: 101 } }).totals.pullRequests, 200);
  assert.throws(() => validateContributions({ ...good, totals: { pullRequests: -1, repositories: 1 } }), /totals/);
  assert.throws(() => validateContributions({ ...good, totals: null }), /totals/);
});

test('recent merges use merge time, retain pinned rows and full project histories', () => {
  const config = { login: 'me', best: [{ repository: 'A/x', number: 6 }], openSource: [{ repository: 'a/x', dynamic: true }] };
  const row = (number, repo = 'a/x') => ({
    number, repository_url: 'https://api.github.com/repos/' + repo, title: 'Change ' + number,
    pull_request: { merged_at: '2026-12-0' + number + 'T00:00:00Z' },
  });
  const items = [1, 2, 3, 4, 5, 6].map(n => row(n)).concat(row(7, 'b/y'), row(8, 'b/y'), row(9, 'c/awesome-lib'));
  const totals = { pullRequests: items.length };
  assert.deepEqual(selectRecent({ totals, items }, config).map(p => p.number), [8, 7, 6, 5, 4, 3, 2, 1]);
  assert.throws(() => selectRecent({ totals, items: items.slice(1) }, config), /incomplete/);
  assert.throws(() => selectRecent({ totals, items: [row(1, 'me/private')] }, config), /invalid recent/);
  assert.throws(() => selectRecent({ totals, items: [{ ...row(1), title: '' }] }, config), /invalid recent/);
});
