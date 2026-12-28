#!/usr/bin/env node
// A validated snapshot of the profile owner's merged pull requests in the repositories marked
// `"dynamic": true` in profile.config.json (the ones with so many that listing them by hand
// would mean editing the config after every merge), plus the headline totals (all merged pull
// requests outside the owner's repositories and the number of repositories they are in). The same search supplies recent public merges for best-prs.md. Import fetchMergedPullRequests() / fetchMergedTotals(), or run: node scripts/contributions.mjs [data/contributions.json]
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PAGE = 100;
const MAX_PAGES = 10;

const validLogin = login => typeof login === 'string' && /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login);
const validRepository = repository => typeof repository === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository);
const validNumber = value => Number.isSafeInteger(value) && value > 0;

function invalid(detail) {
  throw new Error(`Invalid merged pull request data: ${detail}.`);
}

/** Pages of GitHub issue search results for `query`: { total, items }, up to MAX_PAGES pages. */
async function searchIssues({ login, query, token, request }) {
  const items = [];
  let total = null;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const params = new URLSearchParams({ q: query, per_page: String(PAGE), page: String(page) });
    let response;
    try {
      response = await request(`https://api.github.com/search/issues?${params}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': `${login}-profile-artwork`,
        },
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new Error('Could not reach GitHub before the contributions request timed out.');
    }
    if (!response.ok) throw new Error(`GitHub contributions request failed (HTTP ${response.status}).`);
    let json;
    try {
      json = await response.json();
    } catch {
      throw new Error('GitHub contributions response was not valid JSON.');
    }
    if (!json || json.incomplete_results === true || !Number.isSafeInteger(json.total_count) || json.total_count < 0 || !Array.isArray(json.items)) {
      throw new Error('GitHub could not return a complete contributions response.');
    }
    total = json.total_count;
    items.push(...json.items);
    if (items.length >= total || json.items.length < PAGE) break;
  }
  return { total, items };
}

function checkArguments({ login, repository, token }, needRepository) {
  if (typeof token !== 'string' || !token.trim()) throw new Error('GITHUB_TOKEN is required to refresh contributions.');
  if (!validLogin(login)) throw new Error('A valid GitHub login is required.');
  if (needRepository && !validRepository(repository)) throw new Error('A valid repository (owner/name) is required.');
}

/**
 * Every merged pull request `login` authored in `repository`, as ascending unique numbers.
 * Rejects (and changes nothing) if GitHub cannot return the complete list.
 */
export async function fetchMergedPullRequests({
  login,
  repository,
  token = process.env.GITHUB_TOKEN,
  request = fetch,
}) {
  checkArguments({ login, repository, token }, true);
  const { total, items } = await searchIssues({ login, query: `author:${login} is:pr is:merged repo:${repository}`, token, request });
  const numbers = new Set();
  for (const item of items) {
    if (!validNumber(item?.number) || !item.pull_request) invalid('an item is not a pull request');
    numbers.add(item.number);
  }
  if (numbers.size !== total) invalid(`expected ${total} pull requests, received ${numbers.size}`);
  return [...numbers].sort((a, b) => a - b);
}

/**
 * Headline numbers: merged pull requests `login` authored outside their own repositories, and in how
 * many distinct repositories. GitHub search lists at most MAX_PAGES * PAGE results, so beyond that
 * the repository count is a lower bound (it is shown as "N+" anyway).
 */
async function fetchOverview({
  login,
  token = process.env.GITHUB_TOKEN,
  request = fetch,
}) {
  checkArguments({ login, token }, false);
  const { total, items } = await searchIssues({ login, query: `author:${login} is:pr is:merged is:public -user:${login} sort:updated-desc`, token, request });
  const repositories = new Set();
  for (const item of items) {
    if (typeof item?.repository_url !== 'string' || !item.pull_request) invalid('an item is not a pull request');
    repositories.add(item.repository_url);
  }
  return { totals: { pullRequests: total, repositories: repositories.size }, items };
}

export async function fetchMergedTotals(options) {
  return (await fetchOverview(options)).totals;
}

export function validHighlight(pr) {
  return validRepository(pr?.repository) && validNumber(pr.number)
    && typeof pr.title === 'string' && !!pr.title.trim();
}

// Keep pinned work visible. Give frequent projects their own slots so a busy
// repository cannot crowd all the other projects out of the recent list.
export function selectRecent({ totals, items }, config) {
  const rows = items.map(item => {
    const repository = item.repository_url.replace(/^https:\/\/api\.github\.com\/repos\//, '');
    const pr = { repository, number: item.number, title: item.title, mergedAt: item.pull_request.merged_at };
    if (!validHighlight(pr) || !Number.isFinite(Date.parse(pr.mergedAt))
      || repository.split('/')[0].toLowerCase() === config.login.toLowerCase()) invalid('invalid recent merge');
    return pr;
  });
  const key = pr => pr.repository.toLowerCase() + '#' + pr.number;
  if (new Set(rows.map(key)).size !== Math.min(totals.pullRequests, PAGE * MAX_PAGES)) invalid('incomplete merge history');
  const pinned = new Set(config.best.map(key));
  const dynamic = new Set(config.openSource.filter(p => p.dynamic).map(p => p.repository.toLowerCase()));
  const counts = new Map();
  let others = 0;
  return rows.sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt)
    || key(a).localeCompare(key(b))).filter(pr => {
    if (pinned.has(key(pr))) return false;
    const repo = pr.repository.toLowerCase();
    const count = counts.get(repo) || 0;
    if (dynamic.has(repo)) {
      if (count >= 4) return false;
    } else {
      if (count || others >= 8 || /\/awesome(?:[-_.]|$)/.test(repo)) return false;
      others++;
    }
    counts.set(repo, count + 1);
    return true;
  });
}

/** Validate a saved snapshot before rendering. Returns it unchanged, or throws. */
export function validateContributions(snapshot) {
  if (!snapshot || snapshot.schemaVersion !== 1) invalid('unsupported snapshot schema');
  if (!validLogin(snapshot.login)) invalid('invalid snapshot login');
  if (typeof snapshot.updatedAt !== 'string' || !Number.isFinite(Date.parse(snapshot.updatedAt))) invalid('invalid snapshot timestamp');
  if (!snapshot.repositories || typeof snapshot.repositories !== 'object') invalid('missing repositories');
  for (const [repository, prs] of Object.entries(snapshot.repositories)) {
    if (!validRepository(repository)) invalid('invalid repository');
    if (!Array.isArray(prs) || !prs.every(validNumber)) invalid('invalid pull request number');
    if (prs.some((n, i) => i > 0 && n <= prs[i - 1])) invalid('pull requests must be ascending and unique');
  }
  if (snapshot.totals !== undefined) {
    const { pullRequests, repositories } = snapshot.totals ?? {};
    if (!Number.isSafeInteger(pullRequests) || pullRequests < 0 || !Number.isSafeInteger(repositories) || repositories < 0) invalid('invalid totals');
  }
  if (snapshot.recent !== undefined && (!Array.isArray(snapshot.recent)
    || !snapshot.recent.every(pr => validHighlight(pr) && Number.isFinite(Date.parse(pr.mergedAt))))) invalid('invalid recent merges');
  return snapshot;
}

async function main() {
  const [output = 'data/contributions.json', ...extra] = process.argv.slice(2);
  if (extra.length) throw new Error('Usage: node scripts/contributions.mjs [data/contributions.json]');
  const config = JSON.parse(await readFile(new URL('../profile.config.json', import.meta.url), 'utf8'));
  const login = process.env.PROFILE_LOGIN || config.login;
  const repositories = {};
  // Fetch and validate everything before touching the previous snapshot.
  for (const entry of config.openSource.filter(project => project.dynamic)) {
    repositories[entry.repository] = await fetchMergedPullRequests({ login, repository: entry.repository });
  }
  const overview = await fetchOverview({ login });
  const recent = selectRecent(overview, { ...config, login });
  const snapshot = validateContributions({ schemaVersion: 1, login, updatedAt: new Date().toISOString(), totals: overview.totals, repositories, recent });
  const target = resolve(output);
  const temporary = `${target}.${randomUUID()}.tmp`;
  await mkdir(dirname(target), { recursive: true });
  try {
    await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, { flag: 'wx' });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(`Refreshed merged pull requests for ${Object.keys(repositories).length} repositories.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
