#!/usr/bin/env node
// Offline, deterministic artwork. Refresh data with activity.mjs and contributions.mjs before building.
//
// The profile follows emreocel.com as ONE rounded panel whose sky fades into night and back:
//   - Sky:   name, role, toolkit, the paper plane and a cloud bank that dissolves into the night.
//   - Night: GitHub activity and the open-source contributions, like the site's work section.
//   - Sky:   the site's footer hands ("The Creation of Adam"), "Let's build it.", the contact
//            buttons and a cloud bank along the bottom.
// The panel is delivered as a stack of seamless SVG slices. It is only cut where something has to
// be clickable (the best/all merged PRs buttons, each merged-PR pill, the "+N" / arrow cells and the
// contact buttons), so the link area is exactly that button. Every slice paints the same panel in the
// same coordinates and stretches to fill its box exactly, so the cuts are invisible.
//
// Text is measured with real Manrope advances (assets/fonts/manrope-metrics.json) and the fixed
// Geist Mono advance, so the layout is exact without a browser.
import { readFileSync, mkdirSync, writeFileSync, renameSync, rmSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { validateActivity } from './activity.mjs';
import { validateContributions, validHighlight } from './contributions.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const base64 = path => readFileSync(join(root, path)).toString('base64');
const config = JSON.parse(read('profile.config.json'));
const bio = config.bio.join(' ');
const activity = validateActivity(JSON.parse(read('data/activity.json')));
if (activity.login !== config.login) throw new Error('Activity and profile logins must match.');

// The site's palette (emreocel.com styles.css).
const S = {
  ink: '#0A0A0B', night: '#0B0B0D', blue: '#2B5CE6', muted: '#777B83', white: '#FFFFFF',
  skyTop: '#2A60D6', skyBottom: '#78B0EE', duskTop: '#2B4FB4', duskBottom: '#E6A66A',
};
const fonts = {
  full: base64('assets/fonts/manrope-latin.woff2'), // weights 400-800, Turkish letters
  panel: base64('assets/fonts/manrope-panel.woff2'), // ASCII, weights 500-650
  mono: base64('assets/fonts/geist-mono-panel.woff2'), // Geist Mono 500: ASCII, middle dot, em dash
};
// The site's own pictures (assets/site, downscaled copies of emreocel.com/assets/img).
// hero-clouds / foot-clouds: strips cut from generated skies (rows 330-710, the shadowed rows 560-710 at .25 height; rows 745-915; see assets/site/README.md)
const ART_SIZE = { 'hero-clouds': [1536, 268], 'foot-clouds': [1536, 170], 'cloud-puff': [520, 214], 'plane-chrome': [760, 367], 'hand-left': [1337, 490], 'hand-right': [1388, 481] };
const art = Object.fromEntries(Object.keys(ART_SIZE).map(name => [name, 'data:image/webp;base64,' + base64('assets/site/' + name + '.webp')]));
const metrics = JSON.parse(read('assets/fonts/manrope-metrics.json'));

const escape = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[ch]);
const tag = (name, attributes, content = null) => {
  const attrs = Object.entries(attributes).map(([key, value]) => ' ' + key + '="' + escape(value) + '"').join('');
  return '<' + name + attrs + (content === null ? '/>' : '>' + content + '</' + name + '>');
};
const group = (attrs, body) => tag('g', attrs, body);
const rect = attrs => tag('rect', attrs);
const path = attrs => tag('path', attrs);
const num = value => +(+value).toFixed(3);

const SANS = 'Manrope,Arial,sans-serif', MONO = 'Geist Mono,ui-monospace,Menlo,monospace';
/** Width of `value` in px for Manrope at `weight` (kerning off, so draw it with NOKERN). */
const measure = (value, size, weight = 500, tracking = 0) => {
  const table = metrics[String(weight)] || metrics['500'];
  return [...String(value)].reduce((sum, ch) => sum + (table[ch] ?? .58) * size + tracking, 0);
};
/** Geist Mono: every glyph advances .6 em. */
const measureMono = (value, size, tracking = 0) => [...String(value)].length * (size * .6 + tracking);
const NOKERN = { style: 'font-kerning:none' };
const text = (x, y, value, size, extra = {}) => tag('text', {
  x: num(x), y: num(y), fill: S.white, 'font-size': num(size), 'font-family': SANS, 'font-weight': 500, ...extra,
}, escape(value));
const mono = (x, y, value, size, extra = {}) => tag('text', {
  x: num(x), y: num(y), fill: S.white, 'font-size': num(size), 'font-family': MONO, 'font-weight': 500, ...extra,
}, escape(value));
// Pictures are only embedded in the slices they show in (`win`: the slice's window), to keep each slice small.
let win = null;
const shows = (x, y, w, h) => !win || (x < win.x0 + win.w && x + w > win.x0 && y < win.y0 + win.h && y + h > win.y0);
const image = (name, x, y, width, extra = {}) => {
  const height = width * ART_SIZE[name][1] / ART_SIZE[name][0];
  return shows(x, y, width, height) ? tag('image', {
    href: art[name], x: num(x), y: num(y), width: num(width), height: num(height), preserveAspectRatio: 'none', ...extra,
  }) : '';
};
/** The same picture, mirrored around its own vertical axis. */
const mirrored = (name, x, y, width, extra = {}) => {
  const picture = image(name, x, y, width, extra);
  return picture && group({ transform: 'translate(' + num(2 * x + width) + ' 0) scale(-1 1)' }, picture);
};
/** The site's diagonal arrow (M4 12 12 4 M6 4h6v6 on a 16 grid), drawn in a size x size box. */
const arrow = (x, y, size, color = S.white, opacity = 1) => path({
  d: 'M' + num(x + size * .25) + ' ' + num(y + size * .75) + 'L' + num(x + size * .75) + ' ' + num(y + size * .25)
    + 'M' + num(x + size * .375) + ' ' + num(y + size * .25) + 'H' + num(x + size * .75) + 'V' + num(y + size * .625),
  fill: 'none', stroke: color, 'stroke-opacity': opacity, 'stroke-width': num(Math.max(1.4, size * .11)),
  'stroke-linecap': 'round', 'stroke-linejoin': 'round',
});
const hline = (x1, x2, y, opacity = .09) => tag('line', { x1: num(x1), y1: num(y), x2: num(x2), y2: num(y), stroke: S.white, 'stroke-opacity': opacity });
/** The site's eyebrow: a small rounded square, then an upper-case mono label. */
const eyebrow = (x, y, value, size, { opacity = .55, square = S.blue, anchor = 'start' } = {}) => {
  const sq = size * .55, gap = size * .8, tracking = size * .08;
  const label = value.toUpperCase();
  const width = sq + gap + measureMono(label, size, tracking);
  const left = anchor === 'middle' ? x - width / 2 : x;
  return rect({ x: num(left), y: num(y - size * .36 - sq / 2), width: num(sq), height: num(sq), rx: num(sq * .28), fill: square })
    + mono(left + sq + gap, y, label, size, { 'fill-opacity': opacity, 'letter-spacing': num(tracking) });
};

const formatDate = date => new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(date)).toUpperCase();
const updated = formatDate(activity.updatedAt) + ' · ' + activity.updatedAt.slice(11, 16) + ' UTC';
const range = formatDate(activity.range.from) + ' — ' + formatDate(activity.range.to);
const count = new Intl.NumberFormat('en-US').format(activity.totalContributions);
const title = config.name + ' — ' + config.role + ' at ' + config.company;
const city = config.location.split(',')[0].trim();
const description = config.credential + ', ' + config.location + '. Toolkit: ' + config.tools.map(t => t.name).join(', ') + '.';
const icons = config.tools.map(tool => {
  if (!/^[a-z0-9-]+$/.test(tool.slug)) throw new Error('Invalid icon slug.');
  const match = read('assets/icons/' + tool.slug + '.svg').match(/<path d="([^"]+)"/);
  if (!match) throw new Error('Missing icon path: ' + tool.slug);
  return { ...tool, d: match[1] };
});
// The company wordmark (traced vector, assets/brand) replaces the company name in the role line.
const brandSource = read('assets/brand/' + config.companyLogo + '.svg');
const brand = {
  d: brandSource.match(/ d="([^"]+)"/)[1],
  box: brandSource.match(/viewBox="0 0 (\d+) (\d+)"/).slice(1, 3).map(Number),
};
const wordmark = (x, baseline, height, fill = S.white) => group({
  transform: 'translate(' + num(x) + ' ' + num(baseline - height) + ') scale(' + num(height / brand.box[1]) + ')',
  'aria-label': config.company,
}, path({ d: brand.d, 'fill-rule': 'evenodd', fill }));
const wordmarkWidth = height => height * brand.box[0] / brand.box[1];

// ---- Projects -------------------------------------------------------------------------------

// Projects flagged "dynamic" take their merged PR numbers from the daily snapshot (so a new merge
// only changes the +N count); without a usable snapshot the numbers in the config are used.
let contributions = null;
try {
  contributions = validateContributions(JSON.parse(read('data/contributions.json')));
  if (contributions.login !== config.login) contributions = null;
} catch { contributions = null; }
const PILLS = 4; // PR pills per full row; the fifth cell is "+N" (more merged PRs) or an arrow to all of them
const searchUrl = repositories => 'https://github.com/search?q='
  + encodeURIComponent('is:pr author:' + config.login + ' is:merged sort:updated-desc ' + repositories.map(r => 'repo:' + r).join(' '))
  + '&type=pullrequests';

const projects = config.openSource.map(entry => {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(entry.repository)
    || !entry.name || !Array.isArray(entry.prs) || entry.prs.length < 1
    || !entry.prs.every(n => Number.isInteger(n) && n > 0)) {
    throw new Error('Invalid open-source contribution in profile.config.json (at least one merged PR per project).');
  }
  if (!/^[a-z0-9-]+$/.test(entry.logo || '')) throw new Error('Missing or invalid logo for ' + entry.name + ' in profile.config.json.');
  const live = entry.dynamic ? contributions?.repositories?.[entry.repository] : null;
  const pullUrl = (repository, number) => 'https://github.com/' + repository + '/pull/' + number;
  // `also` groups further repositories of the same owner under one row (e.g. AWS: awslabs/mcp and
  // cdklabs/cdk-from-cfn): { repository, prs: [numbers] }, shown after the main repository's PRs.
  const also = entry.also ?? [];
  if (!Array.isArray(also) || !also.every(a => /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(a?.repository)
    && Array.isArray(a.prs) && a.prs.length > 0 && a.prs.every(n => Number.isInteger(n) && n > 0))) {
    throw new Error('Invalid "also" repositories for ' + entry.name + ' in profile.config.json.');
  }
  // `pin` lists the PR numbers to show first, in that order (for a project with more merges than
  // pills); everything else, including future merges, follows and ends up in the "+N" count.
  const pin = entry.pin ?? [];
  if (!Array.isArray(pin) || !pin.every(n => Number.isInteger(n) && n > 0)) {
    throw new Error('Invalid "pin" for ' + entry.name + ' in profile.config.json.');
  }
  const merged = live?.length ? live : entry.prs;
  const ordered = [...pin.filter(n => merged.includes(n)), ...merged.filter(n => !pin.includes(n))];
  const prs = [
    ...ordered.map(number => ({ number, repository: entry.repository, url: pullUrl(entry.repository, number) })),
    ...also.flatMap(a => a.prs.map(number => ({ number, repository: a.repository, url: pullUrl(a.repository, number) }))),
  ];
  const shown = prs.slice(0, PILLS);
  const repositories = [entry.repository, ...also.map(a => a.repository)];
  return {
    ...entry, logoData: base64('assets/logos/' + entry.logo + '.webp'),
    slug: entry.repository.replace('/', '-').toLowerCase(), prs, shown, extra: prs.length - shown.length,
    searchUrl: searchUrl(repositories), repositories,
  };
});
// The header shows the owner's real totals from the daily snapshot as a milestone ("200+ merged PRs",
// "100+ projects"): exact below 100, otherwise rounded down to the nearest 50. Without a snapshot
// it falls back to what the listed projects add up to.
const milestone = n => n < 100 ? String(n) : Math.floor(n / 50) * 50 + '+';
const prTotal = milestone(contributions?.totals?.pullRequests ?? projects.reduce((sum, p) => sum + p.prs.length, 0));
const projectTotal = milestone(contributions?.totals?.repositories ?? projects.length);
const mergedSearchUrl = 'https://github.com/search?q='
  + encodeURIComponent('author:' + config.login + ' is:pr is:merged -user:' + config.login)
  + '&type=pullrequests';
const siteLabel = config.contact.site.replace(/^https?:\/\//, '').replace(/\/$/, '');
const contacts = [
  { key: 'talk', label: 'Let’s talk', href: config.contact.email, primary: true },
  { key: 'site', label: siteLabel, short: 'Website', href: config.contact.site },
  { key: 'linkedin', label: 'LinkedIn', href: config.contact.linkedin },
  { key: 'website', label: config.company, href: config.contact.website, logo: true },
];
// Only the "featured" projects get a row; the rest are in the plain-text list and on the best page.
const featured = projects.filter(p => p.featured);
if (!featured.length) throw new Error('Mark at least one open-source project "featured" in profile.config.json.');
// "Best merged PRs": a hand-picked list ("best" in the config: repository, number, title), rendered
// as best-prs.md. GitHub search cannot pick single PRs, so the list lives in this repository.
const BEST_PAGE = 'best-prs.md';
const bestUrl = 'https://github.com/' + config.login + '/' + config.login + '/blob/main/' + BEST_PAGE;
const projectFor = pr => projects.find(p => p.repositories.some(r => r.toLowerCase() === pr.repository.toLowerCase()));
const best = (config.best ?? []).map(b => {
  if (!validHighlight(b)) throw new Error('Invalid "best" entry in profile.config.json.');
  return b;
});
if (!best.length) throw new Error('List at least one pull request under "best" in profile.config.json.');

// ---- Panel ----------------------------------------------------------------------------------
//
// The panel is { H, stops, art } in the platform's coordinates: one rounded rectangle from y = 0 to
// H. `stops` are the background's [y, colour] stops (sky -> night -> sky), `art` places the pictures.
// Every slice clips to the panel's rounded rectangle, so only the very top and bottom are rounded.

const radius = m => m ? 36 : 30; // the mobile canvas is shown smaller, so its corners are larger

function panelDefs(P, panel) {
  const stop = (offset, color, opacity = 1) => tag('stop', { offset, 'stop-color': color, 'stop-opacity': opacity });
  const { H, stops, art } = panel;
  return [
    tag('linearGradient', { id: 'bg', gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 0, y2: H },
      stops.map(([y, color]) => stop(num(100 * y / H) + '%', color)).join('')),
    tag('radialGradient', { id: 'glow' }, stop('0%', S.white, .30) + stop('45%', S.white, .10) + stop('100%', S.white, 0)),
    tag('radialGradient', { id: 'starglow' }, stop('0%', S.white, .55) + stop('100%', S.white, 0)),
    tag('radialGradient', { id: 'nightglow' }, stop('0%', S.blue, .26) + stop('55%', S.blue, .07) + stop('100%', S.blue, 0)),
    tag('filter', { id: 'lift', x: '-20%', y: '-60%', width: '140%', height: '260%', 'color-interpolation-filters': 'sRGB' },
      tag('feDropShadow', { dx: 0, dy: 10, stdDeviation: 14, 'flood-color': '#081850', 'flood-opacity': .22 })),
    tag('filter', { id: 'halo', x: '-10%', y: '-40%', width: '120%', height: '180%', 'color-interpolation-filters': 'sRGB' },
      tag('feDropShadow', { dx: 0, dy: 2, stdDeviation: 16, 'flood-color': '#102C96', 'flood-opacity': .38 })),
    tag('filter', { id: 'hand', x: '-10%', y: '-20%', width: '120%', height: '160%', 'color-interpolation-filters': 'sRGB' },
      tag('feDropShadow', { dx: 0, dy: 24, stdDeviation: 18, 'flood-color': '#14143C', 'flood-opacity': .35 })),
    tag('filter', { id: 'grain', x: '0%', y: '0%', width: '100%', height: '100%' }, [
      tag('feTurbulence', { type: 'fractalNoise', baseFrequency: '.8', numOctaves: 2, stitchTiles: 'stitch', seed: 7 }),
      tag('feColorMatrix', { type: 'saturate', values: 0 }),
      tag('feComponentTransfer', {}, tag('feFuncA', { type: 'linear', slope: .6 })),
    ].join('')),
    tag('clipPath', { id: 'panel' }, rect({ x: 0, y: 0, width: P.W, height: H, rx: radius(P.mobile) })),
    tag('clipPath', { id: 'tile', clipPathUnits: 'objectBoundingBox' }, rect({ width: 1, height: 1, rx: .27 })),
  ].join('');
}

/**
 * Stars in the band [y0, y1]: deterministic (seeded), brighter towards the darker end (`dark`: 'top'
 * or 'bottom'). Only the stars inside the current slice are written.
 */
function stars(P, { y0, y1, dark, seed }) {
  let state = seed;
  const random = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ state >>> 15, 1 | state); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const scale = P.mobile ? 1.35 : 1, count = Math.round(P.W * (y1 - y0) / (P.mobile ? 2600 : 3400));
  const out = [];
  for (let i = 0; i < count; i++) {
    const x = random() * P.W, along = random(), y = y0 + along * (y1 - y0);
    const depth = dark === 'top' ? 1 - along : along; // 1 at the dark end
    const size = random(), twinkle = random();
    if (twinkle > .4 + .6 * depth) continue; // thinner towards the light
    const r = (size > .93 ? 1.5 : size > .7 ? 1.05 : .7) * scale;
    if (!shows(x - 6, y - 6, 12, 12)) continue;
    const opacity = num(.35 + .6 * depth * (.4 + .6 * random()));
    if (size > .93) out.push(tag('circle', { cx: num(x), cy: num(y), r: num(5 * scale), fill: 'url(#starglow)', opacity }));
    out.push(tag('circle', { cx: num(x), cy: num(y), r: num(r), fill: S.white, opacity }));
  }
  return out.join('');
}

/** The panel's background, in panel coordinates. */
function painting(P, panel) {
  const { W, mobile: m } = P, { H, art } = panel;
  const { sky, night, foot } = art;
  return [
    rect({ x: 0, y: 0, width: W, height: H, fill: 'url(#bg)' }),
    // sky: the cloud bank (its picture darkens into the navy by itself; only the slices it reaches carry it),
    // light from the top right, a small cloud, the paper plane
    shows(sky.clouds.x, sky.clouds.y, sky.clouds.w, sky.clouds.h)
      ? image('hero-clouds', sky.clouds.x, sky.clouds.y, sky.clouds.w, { height: num(sky.clouds.h) }) : '',
    tag('ellipse', { cx: num(W * .8), cy: m ? 50 : 40, rx: num(W * .55), ry: m ? 360 : 300, fill: 'url(#glow)' }),
    image('cloud-puff', ...sky.puff, { opacity: .95 }),
    image('plane-chrome', ...sky.plane),
    stars(P, foot.stars),
    // night: the site card's blue glows
    tag('ellipse', { cx: num(W * .92), cy: night.top + (m ? 160 : 110), rx: num(W * .5), ry: m ? 300 : 260, fill: 'url(#nightglow)' }),
    tag('ellipse', { cx: num(W * .06), cy: night.end - 30, rx: num(W * .45), ry: m ? 260 : 200, fill: 'url(#nightglow)', opacity: .5 }),
    // footer: the site's hands, then clouds along the bottom
    tag('ellipse', { cx: num(W * .5), cy: foot.glowY, rx: num(W * .6), ry: m ? 320 : 260, fill: 'url(#glow)', opacity: .55 }),
    image('hand-left', foot.left, foot.handsY, foot.handW, { filter: 'url(#hand)' }),
    image('hand-right', foot.right, foot.handsY, foot.handW, { filter: 'url(#hand)' }),
    image('foot-clouds', foot.strip.x, foot.strip.y, foot.strip.w),
    // the grain covers the SAME rectangle in every slice, so neighbouring slices continue one texture
    rect({ x: 0, y: 0, width: W, height: H, filter: 'url(#grain)', opacity: .22, style: 'mix-blend-mode:soft-light' }),
  ].join('');
}

/** A seamless slice (x0, y0, w, h) of the panel. */
function slice(P, panel, window, items, { label: aria = '', desc = '', fullFont = false } = {}) {
  win = window;
  const { x0, y0, w, h } = window;
  const useSans = items.includes('font-family="Manrope'), useMono = items.includes('font-family="Geist Mono');
  const faces = [
    useSans ? '@font-face{font-family:Manrope;src:url(data:font/woff2;base64,' + (fullFont ? fonts.full : fonts.panel)
      + ') format("woff2");font-weight:' + (fullFont ? '400 800' : '500 650') + ';}' : '',
    useMono ? '@font-face{font-family:"Geist Mono";src:url(data:font/woff2;base64,' + fonts.mono + ') format("woff2");font-weight:500;}' : '',
  ].join('');
  // preserveAspectRatio="none": when the browser rounds a slice's box to whole pixels, the slice
  // stretches by that fraction instead of leaving a transparent hairline at its edge.
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + tag('svg', {
    xmlns: 'http://www.w3.org/2000/svg', width: num(w), height: num(h), viewBox: '0 0 ' + num(w) + ' ' + num(h), preserveAspectRatio: 'none',
    ...(aria ? { role: 'img', 'aria-label': aria } : { 'aria-hidden': 'true' }),
  }, [
    desc ? tag('title', {}, escape(aria)) + tag('desc', {}, escape(desc)) : '',
    tag('defs', {}, (faces ? tag('style', {}, faces + 'text{font-kerning:normal}') : '') + panelDefs(P, panel)),
    group({ transform: 'translate(' + num(-x0) + ' ' + num(-y0) + ')' },
      group({ 'clip-path': 'url(#panel)' }, painting(P, panel) + items)),
  ].join('\n')) + '\n';
}

// ---- Pieces ---------------------------------------------------------------------------------

/** A project logo as a rounded tile with a hairline ring. */
const logoTile = (project, x, y, size) => tag('image', {
  href: 'data:image/webp;base64,' + project.logoData, x: num(x), y: num(y), width: size, height: size, 'clip-path': 'url(#tile)',
}) + rect({ x: num(x + .5), y: num(y + .5), width: size - 1, height: size - 1, rx: num(size * .27), fill: 'none', stroke: S.white, 'stroke-opacity': .14 });

const mergeIcon = (x, y, size, opacity = .55) => group({ transform: 'translate(' + num(x) + ' ' + num(y) + ') scale(' + num(size / 16) + ')',
  fill: 'none', stroke: S.white, 'stroke-opacity': opacity, 'stroke-width': 1.6, 'stroke-linecap': 'round' }, [
  tag('circle', { cx: 4, cy: 3, r: 2 }), tag('circle', { cx: 4, cy: 13, r: 2 }), tag('circle', { cx: 12, cy: 8, r: 2 }),
  path({ d: 'M4 5V11M4 5C4 7.6 6.6 8 10 8' }),
].join(''));

/** The site's mono pill (".oss-list a"): hairline border, faint fill. */
const pillShell = (x, y, w, h) => rect({ x: num(x), y: num(y), width: num(w), height: num(h), rx: num(h / 2), fill: S.white, 'fill-opacity': .045, stroke: S.white, 'stroke-opacity': .16 });

function prPill(x, y, w, h, number, m) {
  const label = '#' + number;
  const size = m ? 16.5 : 15.5, icon = m ? 0 : 14, gap = 8, arrowSize = m ? 0 : 14;
  const content = (icon ? icon + gap : 0) + measureMono(label, size) + (arrowSize ? gap - 3 + arrowSize : 0);
  const left = x + (w - content) / 2, middle = y + h / 2;
  return pillShell(x, y, w, h)
    + (icon ? mergeIcon(left, middle - icon / 2, icon) : '')
    + mono(left + (icon ? icon + gap : 0), middle + size * .35, label, size)
    + (arrowSize ? arrow(left + content - arrowSize, middle - arrowSize / 2, arrowSize, S.white, .6) : '');
}
/**
 * The row's last pill, the same size as the PR pills: "+N ↗" for the merged PRs that did not fit,
 * or just "↗" when every merged PR is shown. Either way it opens all of the project's merged PRs.
 */
function endPill(x, y, w, h, extra, m) {
  const label = extra ? '+' + extra : '';
  const size = m ? 16.5 : 15.5, a = label ? (m ? 15 : 14) : (m ? 19 : 17), gap = label ? 5 : 0;
  const content = (label ? measureMono(label, size) : 0) + gap + a;
  const left = x + (w - content) / 2, middle = y + h / 2;
  return pillShell(x, y, w, h)
    + (label ? mono(left, middle + size * .35, label, size) : '')
    + arrow(left + content - a, middle - a / 2, a, S.white, label ? .6 : .85);
}
/** A header button: the site's blue pill (primary) or the glass pill, with the diagonal arrow. */
function linkPill(x, y, w, h, label, size, primary) {
  const a = size * .8, content = measure(label, size, 600) + 7 + a;
  const left = x + (w - content) / 2, middle = y + h / 2;
  return (primary
    ? rect({ x: num(x), y: num(y), width: num(w), height: h, rx: h / 2, fill: S.blue, filter: 'url(#lift)' })
    : pillShell(x, y, w, h))
    + text(left, middle + size * .36, label, size, { 'font-weight': 600, ...NOKERN })
    + arrow(left + content - a, middle - a / 2, a, S.white, primary ? 1 : .75);
}

const CAL_COLORS = ['#18191E', '#1D3A86', '#2B5CE6', '#6F96F3', '#D2DEFB']; // the site's blue, faint to bright
function calendar(x, y, width, m) {
  const gap = m ? 2.6 : 3.6;
  const step = (width + gap) / activity.weeks.length;
  const size = step - gap;
  const nonzero = activity.weeks.flatMap(w => w.contributionDays).map(d => d.contributionCount)
    .filter(n => n > 0).sort((a, b) => a - b);
  const quantile = p => nonzero[Math.min(nonzero.length - 1, Math.floor(nonzero.length * p))] || 1;
  const thresholds = [.25, .5, .75].map(quantile);
  const level = n => n === 0 ? 0 : 1 + thresholds.filter(t => n > t).length;
  const svg = activity.weeks.map((week, wi) => week.contributionDays.map(day => tag('rect', {
    x: num(x + wi * step), y: num(y + day.weekday * step), width: num(size), height: num(size), rx: m ? 1.6 : 2.4,
    fill: CAL_COLORS[level(day.contributionCount)],
  }, tag('title', {}, day.date + ': ' + day.contributionCount + ' contributions'))).join('')).join('');
  return { svg, height: step * 7 - gap };
}
function legend(xRight, y, square, size) {
  const gap = square * .42, labelGap = size * .8, tracking = size * .06;
  let x = xRight - measureMono('MORE', size, tracking);
  const out = [mono(x, y, 'MORE', size, { 'fill-opacity': .42, 'letter-spacing': num(tracking) })];
  x -= labelGap + CAL_COLORS.length * (square + gap) - gap;
  CAL_COLORS.forEach((c, i) => out.push(rect({ x: num(x + i * (square + gap)), y: num(y - size * .36 - square / 2), width: square, height: square, rx: 2, fill: c })));
  out.push(mono(x - labelGap, y, 'LESS', size, { 'fill-opacity': .42, 'letter-spacing': num(tracking), 'text-anchor': 'end' }));
  return out.join('');
}

/** "Full Stack Developer at" + the company wordmark on one baseline. */
function roleLine(x, baseline, size, logoHeight) {
  const lead = config.role + ' at';
  return text(x, baseline, lead, size, NOKERN)
    + wordmark(x + measure(lead, size, 500) + size * .34, baseline + logoHeight * .04, logoHeight);
}

/** The toolkit as glass chips (icon and name), scaled down if needed to fit `maxWidth`. */
function toolkit(x, y, h, maxWidth, m) {
  const base = m ? 20 : 17, iconBase = m ? 24 : 20, pad = m ? 16 : 16, gap = m ? 8 : 10;
  const widthAt = s => icons.reduce((sum, t) => sum + pad * 2 + iconBase * s / base + 8 + measure(t.name, s, 600), 0) + gap * (icons.length - 1);
  let s = base;
  while (s > 11 && widthAt(s) > maxWidth) s -= .25;
  const ic = iconBase * s / base;
  let cx = x;
  return icons.map(t => {
    const w = pad * 2 + ic + 8 + measure(t.name, s, 600);
    const isz = ic * Math.min(1.25, t.opticalScale || 1);
    const chip = rect({ x: num(cx), y, width: num(w), height: h, rx: h / 2, fill: S.ink, 'fill-opacity': .72, stroke: S.white, 'stroke-opacity': .16, filter: 'url(#lift)' })
      + group({ transform: 'translate(' + num(cx + pad + (ic - isz) / 2) + ' ' + num(y + (h - isz) / 2) + ') scale(' + num(isz / 24) + ')', 'aria-label': t.name },
        path({ d: t.d, fill: S.white }))
      + text(cx + pad + ic + 8, y + h / 2 + s * .36, t.name, s, { 'font-weight': 600, ...NOKERN });
    cx += w + gap;
    return chip;
  }).join('');
}

/** The site's black pill ("btn-ink") or its frosted one ("btn-dim"), with the diagonal arrow. */
function button(x, y, w, h, { label, logo, primary }, size, withArrow) {
  const shell = primary
    ? rect({ x: num(x), y: num(y), width: num(w), height: h, rx: h / 2, fill: S.ink, filter: 'url(#lift)' })
    : rect({ x: num(x), y: num(y), width: num(w), height: h, rx: h / 2, fill: S.ink, 'fill-opacity': .7, stroke: S.white, 'stroke-opacity': .16, filter: 'url(#lift)' }); // dark glass: readable over the clouds
  const a = size * .85;
  const content = (logo ? wordmarkWidth(size * .92) : measure(label, size, 600)) + (withArrow ? 8 + a : 0);
  const left = x + (w - content) / 2, middle = y + h / 2;
  return shell + (logo
    ? wordmark(left, middle + size * .46, size * .92)
    : text(left, middle + size * .36, label, size, { 'font-weight': 600, ...NOKERN }))
    + (withArrow ? arrow(left + content - a, middle - a / 2, a) : '');
}

// ---- Plan -----------------------------------------------------------------------------------

const CELL = 12.5, EDGE = 4; // row shares of the width: name | 4 x PR | end pill | edge
const LINKS = [21, 20]; // header buttons (best, all), shares of the width, ending at the right edge

/** Plan the profile for one platform: every slice with its window, items and optional link. */
function plan(mobile) {
  const m = mobile, W = m ? 640 : 1200;
  const P = { W, mobile };
  const panel = { H: 0, stops: [], art: {} };
  const slices = [];
  const pct = w => (100 * w / W).toFixed(4) + '%';
  const pad = W * EDGE / 100; // the margin of the night content = the edge cell

  // -- Sky: name, role, toolkit, then the cloud bank dissolving into the night ---------------------
  const inset = m ? 30 : 60, nameSize = m ? 84 : 78;
  const at = m ? { brow: 44, name: 150, role: 200, chips: 232, chipH: 50 } : { brow: 32, name: 130, role: 170, chips: 200, chipH: 42 };
  const hero = [
    eyebrow(inset, at.brow, config.credential + ' · ' + city + (m ? '' : ' · TR'), m ? 19 : 14, { opacity: .92, square: S.white }),
    text(inset - 4, at.name, config.name + '.', nameSize, { 'font-weight': 600, 'letter-spacing': num(-nameSize * .045) }),
    roleLine(inset, at.role, m ? 26 : 23, m ? 23 : 21),
    toolkit(inset, at.chips, at.chipH, m ? W - 2 * inset : 640, m),
  ];
  // The generated sky (1536x1024): plain blue above row 330, cloud tops from row 365 (left tower), the clouds
  // darken into navy by themselves and the navy is plain from row ~780. Only rows 330-710 are a picture (its
  // shadowed rows 560-710 kept at .25 of their height, so the header stays short while the lit clouds keep their
  // shape); the plain rows are its own row colours as gradient stops, so the picture's soft edges disappear into them.
  // Drawn as flat as the reference band (height .77 of the width scale on desktop); below the picture the
  // plain navy rows are drawn shorter too, so the blue ends sooner.
  const sx = m ? .56 : W / 1536, sy = m ? .5 : sx * .77;
  const towerY = m ? 212 : 170; // the left tower rises behind the role line and the toolkit
  const rowY = r => r <= 560 ? towerY + (r - 365) * sy
    : r <= 710 ? towerY + 195 * sy + (r - 560) * sy * .25 : towerY + (195 + 150 * .25) * sy + (r - 710) * sy * .5;
  const clouds = { x: (W - 1536 * sx) / 2, y: rowY(330), w: 1536 * sx, h: 268 * sy };
  const heroH = Math.round(rowY(710)); // the picture ends here, in the clouds' navy shadow
  const nightTop = rowY(960) + (m ? 150 : 120); // the last navy gives way to the night under the calendar
  panel.art.sky = {
    clouds,
    puff: m ? [W - 150, 100, 92] : [600, 40, 112], plane: m ? [W - 180, 18, 136] : [W - 380, 26, 240],
  };
  const SKY = [[0, '#1E60E5'], [100, '#266BEE'], [200, '#327BF3'], [300, '#438DF7'], [360, '#4F9AFB'], [700, '#3864A2'], [710, '#335F9D'],
    [720, '#2F5997'], [740, '#27508E'], [760, '#214783'], [780, '#1B3E79'], [800, '#16366E'], [840, '#10285B'],
    [900, '#0A183F'], [960, '#091131']];
  const first = SKY.findLast(([r]) => rowY(r) <= 0) || SKY[0];
  panel.stops.push([0, first[1]], ...SKY.filter(([r]) => rowY(r) > 0).map(([r, c]) => [rowY(r), c]),
    [(rowY(960) + nightTop) / 2, '#0A0E1F'], [nightTop, S.night]);
  slices.push({ name: 'hero', win: { x0: 0, y0: 0, w: W, h: heroH }, w: '100%', fullFont: true,
    items: hero.join(''), label: title, desc: description });

  // -- Night: activity, then the open-source header --------------------------------------------
  const head = [];
  let cy;
  if (m) {
    const calY = heroH + 118, top = calY - 166, nx = pad + measure(count, 56, 600) + 16;
    head.push(
      eyebrow(pad, top + 64, 'GitHub activity', 19),
      text(pad - 2, top + 134, count, 56, { 'font-weight': 600, 'letter-spacing': -2 }),
      text(nx, top + 108, 'contributions', 22, { 'fill-opacity': .62 }),
      text(nx, top + 134, 'in the last 365 days', 22, { 'fill-opacity': .62 }),
    );
    const cal = calendar(pad, calY, W - 2 * pad, true);
    head.push(cal.svg, mono(pad, calY + cal.height + 42, range, 16, { 'fill-opacity': .45, 'letter-spacing': .8 }), legend(W - pad, calY + cal.height + 42, 12, 16));
    cy = calY + cal.height + 80;
  } else {
    const calW = 780, calY = heroH + 48, cal = calendar(pad, calY, calW, false), colX = pad + calW + 52;
    head.push(
      eyebrow(pad, calY - 36, 'GitHub activity', 14),
      mono(W - pad, calY - 36, 'UPDATED ' + updated, 12.5, { 'fill-opacity': .4, 'text-anchor': 'end', 'letter-spacing': 1 }),
      cal.svg,
      mono(pad, calY + cal.height + 34, range, 12.5, { 'fill-opacity': .42, 'letter-spacing': 1 }),
      text(colX - 3, calY + 52, count, 56, { 'font-weight': 600, 'letter-spacing': -2.4 }),
      text(colX, calY + 84, 'contributions in', 17, { 'fill-opacity': .6 }),
      text(colX, calY + 107, 'the last 365 days', 17, { 'fill-opacity': .6 }),
      legend(W - pad, calY + cal.height + 34, 11, 12.5),
    );
    cy = calY + cal.height + 64;
  }
  head.push(hline(pad, W - pad, cy, .09));
  const headY = cy + (m ? 14 : 10);
  slices.push({ name: 'activity', win: { x0: 0, y0: heroH, w: W, h: headY - heroH }, w: '100%', daily: true, items: head.join(''),
    label: count + ' GitHub contributions in the last 365 days. Open source: ' + prTotal + ' merged pull requests in ' + projectTotal + ' projects.',
    desc: 'Contribution calendar ' + range + '. Updated ' + updated + '.' });

  // One row: the open-source totals on the left, "Best merged PRs" and "All merged PRs" on the right.
  const headH = m ? 80 : 64;
  const allX0 = W - pad - W * LINKS[1] / 100, bestX0 = allX0 - W * LINKS[0] / 100;
  const sectionTitle = (m ? prTotal + ' PRs · ' : 'Open source · ' + prTotal + ' merged PRs · ') + projectTotal + ' projects';
  // the eyebrow (its square, then the upper-case mono label) shrinks to fit left of the buttons
  let es = m ? 16 : 14;
  while (es > 10 && es * 1.6 + measureMono(sectionTitle.toUpperCase(), es) * 1.08 > bestX0 - pad - 16) es -= .25;
  const titleSvg = eyebrow(pad, headY + headH / 2 + es * .36, sectionTitle, es);
  const lph = m ? 48 : 40, lpy = headY + (headH - lph) / 2, lgap = m ? 8 : 10;
  const links = [
    { key: 'best', label: m ? 'Best PRs' : 'Best merged PRs', href: bestUrl, x0: bestX0, primary: true },
    { key: 'all', label: m ? 'All PRs' : 'All merged PRs', href: mergedSearchUrl, x0: allX0 },
  ];
  let ls = m ? 19 : 15.5;
  const lw = (l, s) => measure(l.label, s, 600) + 7 + s * .8 + (m ? 26 : 40);
  while (links.some((l, k) => lw(l, ls) > W * LINKS[k] / 100 - lgap)) ls -= .25;
  // right-aligned: each button ends where its cell ends (minus the gap between the two)
  const linkSvg = links.map((l, k) => {
    const cellEnd = l.x0 + W * LINKS[k] / 100 - (k === links.length - 1 ? 0 : lgap / 2), bw = lw(l, ls);
    return linkPill(cellEnd - bw, lpy, bw, lph, l.label, ls, l.primary);
  }).join('');
  const headItems = titleSvg + linkSvg;
  slices.push({ name: 'oss-title', win: { x0: 0, y0: headY, w: bestX0, h: headH }, w: pct(bestX0), items: headItems, label: sectionTitle });
  links.forEach((l, k) => slices.push({ name: 'oss-' + l.key, win: { x0: l.x0, y0: headY, w: W * LINKS[k] / 100, h: headH }, w: pct(W * LINKS[k] / 100),
    href: l.href, items: headItems, label: k ? 'All merged pull requests on GitHub' : 'Best merged pull requests' }));
  slices.push({ name: 'oss-end', win: { x0: W - pad, y0: headY, w: pad, h: headH }, w: pct(pad), items: headItems });

  // -- Rows: logo, name and repository | four merged-PR pills | "+N" or the arrow ---------------------
  const cellW = W * CELL / 100;
  const rowH = m ? 86 : 74, tile = 44, pillH = m ? 46 : 40, pillGap = m ? 7 : 12, nameSize2 = m ? 23 : 20;
  const fit = (value, size, room, width) => { let s = size; while (s > 12 && width(value, s) > room) s -= .25; return s; };
  const rowHead = (p, x, rowY, avail) => {
    const textX = x + tile + (m ? 14 : 16), room = avail - (textX - x) - 10;
    const repoText = p.repositories.join(' · ');
    const rs = fit(repoText, m ? 15 : 13, room, measureMono), showRepo = measureMono(repoText, rs) <= room && rs >= (m ? 12.5 : 11);
    const ns = fit(p.name, nameSize2, room, (v, s) => measure(v, s, 600));
    return logoTile(p, x, rowY + (rowH - tile) / 2, tile)
      + text(textX, rowY + (showRepo ? (m ? 39 : 33) : rowH / 2 + ns * .36), p.name, ns, { 'font-weight': 600, 'letter-spacing': -.2 })
      + (showRepo ? mono(textX, rowY + (m ? 65 : 54), repoText, rs, { 'fill-opacity': .48 }) : '');
  };
  cy = headY + headH;
  for (const p of featured) {
    const rule = hline(pad, W - pad, cy, .08);
    // fewer than four PRs: the pills keep their cells on the right and the name cell grows
    const nameW = W - pad - (p.shown.length + 1) * cellW;
    slices.push({ name: p.slug + '-info', win: { x0: 0, y0: cy, w: nameW, h: rowH }, w: pct(nameW),
      items: rule + rowHead(p, pad, cy, nameW - pad), label: p.name + ' (' + p.repositories.join(', ') + ')' });
    p.shown.forEach((pr, k) => {
      const x0 = nameW + k * cellW;
      slices.push({ name: p.slug + '-pr' + k, win: { x0, y0: cy, w: cellW, h: rowH }, w: pct(cellW),
        items: rule + prPill(x0 + pillGap / 2, cy + (rowH - pillH) / 2, cellW - pillGap, pillH, pr.number, m),
        href: pr.url, label: p.name + ' merged pull request #' + pr.number });
    });
    const x0 = W - pad - cellW; // the end cell also takes the edge margin
    slices.push({ name: p.slug + '-more', win: { x0, y0: cy, w: cellW + pad, h: rowH }, w: pct(cellW + pad), href: p.searchUrl,
      items: rule + endPill(x0 + pillGap / 2, cy + (rowH - pillH) / 2, cellW - pillGap, pillH, p.extra, m),
      label: p.extra ? p.name + ': ' + p.extra + ' more merged pull request' + (p.extra === 1 ? '' : 's') : p.name + ': all merged pull requests' });
    cy += rowH;
  }
  const rowsEnd = cy;
  panel.art.night = { top: nightTop, end: rowsEnd };

  // -- Footer sky: the hands, "Let's build it.", the contact buttons, clouds ----------------------
  const handW = W * (m ? .78 : .37), handH = handW * ART_SIZE['hand-left'][1] / ART_SIZE['hand-left'][0];
  const handsY = rowsEnd + (m ? 56 : 48);
  let ctaSize = m ? 72 : 58;
  while (measure(config.cta.title, ctaSize, 600) - ctaSize * .05 * config.cta.title.length > W - 2 * (m ? 30 : 60)) ctaSize -= 1;
  const ctaY = handsY + handH + (m ? 38 : 26);
  const barY = ctaY + (m ? 22 : 18), barH = m ? 84 : 66, bh = m ? 58 : 48;
  const H = barY + barH + (m ? 22 : 18);
  panel.art.foot = {
    handsY, handW, left: m ? W / 2 - 40 - handW : 0, right: m ? W / 2 + 40 : W - handW, // the arms leave the panel's edge
    glowY: ctaY,
    stars: { y0: rowsEnd + 12, y1: handsY + 30, dark: 'top', seed: 29 },
  };
  // the generated footer sky (image rows 0-770 down to its horizon), then its cloud strip (rows 745-915) behind the buttons
  const footW = m ? 1100 : W, fk = footW / 1536, horizonF = barY - (m ? 10 : 8);
  panel.art.foot.strip = { x: (W - footW) / 2, y: horizonF - (770 - 745) * fk, w: footW };
  const at770 = f => rowsEnd + (horizonF - rowsEnd) * f;
  panel.stops.push([rowsEnd + 6, S.night], [at770(.13), '#000625'], [at770(.39), '#010D4E'], [at770(.52), '#021A82'], [at770(.65), '#0738BA'],
    [at770(.78), '#1761E6'], [at770(.91), '#358CF9'], [horizonF, '#72B5F8'], [H, '#9CC8F5']);
  slices.push({ name: 'call-to-action', win: { x0: 0, y0: rowsEnd, w: W, h: barY - rowsEnd }, w: '100%', label: config.cta.title,
    items: hline(pad, W - pad, rowsEnd, .08)
      + text(W / 2, ctaY, config.cta.title, ctaSize, { 'font-weight': 600, 'letter-spacing': num(-ctaSize * .05), 'text-anchor': 'middle', filter: 'url(#halo)' }) });
  // four buttons in equal cells across the middle 90% (the same shares on both platforms)
  const side = W * .05, cellC = (W - 2 * side) / contacts.length, withArrow = !m;
  const labelOf = c => m && c.short ? c.short : c.label;
  const contentOf = (c, s) => (c.logo ? wordmarkWidth(s * .92) : measure(labelOf(c), s, 600)) + (withArrow ? 8 + s * .85 : 0);
  let bs = m ? 20 : 17;
  while (bs > 12 && contacts.some(c => contentOf(c, bs) > cellC - (m ? 8 : 18) - (m ? 24 : 40))) bs -= .5;
  slices.push({ name: 'contact-start', win: { x0: 0, y0: barY, w: side, h: barH }, w: pct(side), items: '' });
  contacts.forEach((c, k) => {
    const x0 = side + k * cellC;
    const bw = Math.min(cellC - (m ? 8 : 18), contentOf(c, bs) + (m ? 30 : 56));
    slices.push({ name: 'contact-' + c.key, win: { x0, y0: barY, w: cellC, h: barH }, w: pct(cellC), href: c.href, label: c.label,
      items: button(x0 + (cellC - bw) / 2, barY + (barH - bh) / 2, bw, bh, { ...c, label: labelOf(c) }, bs, withArrow) });
  });
  slices.push({ name: 'contact-end', win: { x0: W - side, y0: barY, w: side, h: barH }, w: pct(side), items: '' });
  slices.push({ name: 'footer', win: { x0: 0, y0: barY + barH, w: W, h: H - barY - barH }, w: '100%', items: '' });
  panel.H = H;
  for (const s of slices) s.panel = panel;
  return { P, slices };
}

// ---- Build ----------------------------------------------------------------------------------

const outputs = {};
const platforms = [false, true].map(plan);
// Both platforms must cut the same slices, in the same order and at the same shares of the width.
const layout = platforms.map(p => p.slices.map(s => s.name + '|' + s.w).join(','));
if (layout[0] !== layout[1]) throw new Error('Desktop and mobile slices differ.');
// Content-hashed names: a file that changes gets a new URL, so GitHub's image caches (which
// ignore ?query strings) can never serve a stale slice next to fresh ones.
const hashed = { desktop: {}, mobile: {} };
for (const { P, slices } of platforms) {
  const key = P.mobile ? 'mobile' : 'desktop';
  for (const s of slices) {
    const svg = slice(P, s.panel, s.win, s.items, { label: s.label, desc: s.desc, fullFont: !!s.fullFont });
    const file = (s.daily ? 'dist/' : 'dist/panel/') + s.name + (P.mobile ? '-mobile' : '') + '.'
      + createHash('sha256').update(svg).digest('hex').slice(0, 10) + '.svg';
    outputs[file] = svg;
    hashed[key][s.name] = file;
  }
}
const picture = s => '<picture><source media="(max-width: 680px)" srcset="./' + hashed.mobile[s.name]
  + '"><img src="./' + hashed.desktop[s.name] + '" alt="' + escape(s.label || '') + '" width="' + s.w + '" align="top"></picture>';
// No whitespace between images and no blank lines inside the block: the slices must touch.
const panelHtml = platforms[0].slices.map(s => s.href ? '<a href="' + escape(s.href) + '">' + picture(s) + '</a>' : picture(s)).join('');
const readme = [
  '<!-- Generated by scripts/build.mjs. Edit profile.config.json or the renderer. -->',
  '<div align="center">',
  panelHtml,
  '</div>', '',
  '<details>',
  '<summary>Profile in plain text</summary>', '',
  '**' + config.name + '** · ' + config.credential + ' · ' + config.location + '<br>',
  config.role + ' at [' + config.company + '](' + config.contact.website + ').', '',
  bio, '',
  '**A focused toolkit:** ' + config.tools.map(t => t.name).join(' · ') + '.', '',
  '**GitHub activity:** ' + count + ' contributions from ' + activity.range.from + ' through ' + activity.range.to + '.<br>',
  'Last successful refresh: ' + updated + '. Activity refreshes daily.<br>',
  '[View activity on GitHub](https://github.com/' + config.login + '?tab=overview)', '',
  '**Open source:** ' + prTotal + ' merged pull requests in ' + projectTotal + ' projects beyond my own repositories ([the best of them](' + bestUrl + '), [all of them](' + mergedSearchUrl + ')). Selected:', '',
  ...projects.map(p => '- [' + p.name + '](https://github.com/' + p.repository + ') - '
    + (p.repositories.length > 1
      ? p.repositories.map(repository => '[' + repository + '](https://github.com/' + repository + '): '
        + p.prs.filter(pr => pr.repository === repository).map(pr => '[#' + pr.number + '](' + pr.url + ')').join(', ')).join('; ')
      : p.prs.map(pr => '[#' + pr.number + '](' + pr.url + ')').join(', '))),
  '',
  '**Contact:** [Let’s talk](' + config.contact.email + ') · [' + siteLabel + '](' + config.contact.site + ') · [LinkedIn](' + config.contact.linkedin + ') · [' + config.company + '](' + config.contact.website + ')', '',
  '</details>', '',
].join('\n');

// The best merged PRs page: the "best" list, grouped by project in the order it is written.
// Titles come from GitHub. Keep Markdown links, HTML and table delimiters inert.
const cell = value => value.replace(/\s+/g, ' ').trim().replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/[\\|[\]*_~`]/g, '\\$&');
const key = pr => pr.repository.toLowerCase() + '#' + pr.number;
// Seed the project order from the curated list, then append newly active projects.
const groups = new Map();
function groupFor(pr) {
  const project = projectFor(pr) ?? { name: pr.repository, repository: pr.repository };
  const id = project.repository.toLowerCase();
  if (!groups.has(id)) groups.set(id, { project, items: new Map() });
  return groups.get(id);
}
for (const pr of best) groupFor(pr);
for (const pr of contributions?.recent ?? []) groupFor(pr).items.set(key(pr), pr);
for (const pr of best) {
  const items = groupFor(pr).items;
  if (!items.has(key(pr))) items.set(key(pr), pr);
}
const table = items => [
  '| Pull request | Repository |',
  '| --- | --- |',
  ...items.map(b => {
    const url = 'https://github.com/' + b.repository + '/pull/' + b.number;
    return '| [' + cell(b.title) + '](' + url + ') | [' + b.repository + '#' + b.number + '](' + url + ') |';
  }), '',
];
const preview = 5;
const bestPage = [
  '<!-- Generated by scripts/build.mjs from profile.config.json and data/contributions.json. -->',
  '# Best merged pull requests', '',
  'Selected contributions and recent merges across **' + (contributions?.totals?.repositories ?? projectTotal)
    + ' public repositories** outside my own. Recent merges refresh daily.<br>',
  '[All ' + (contributions?.totals?.pullRequests ?? prTotal) + ' merged pull requests on GitHub ↗](' + mergedSearchUrl + ') · [Back to the profile](https://github.com/' + config.login + ')', '',
  ...[...groups.values()].flatMap(({ project, items }) => {
    const rows = [...items.values()];
    const extra = rows.length - preview;
    const logo = project.logo ? '<img src="assets/logos/' + project.logo + '.webp" width="24" height="24" alt=""> ' : '';
    return [
      '## ' + logo + project.name, '',
      ...table(rows.slice(0, preview)),
      ...(extra > 0 ? [
        '<details>', '<summary>Show ' + extra + ' more ' + (extra === 1 ? 'PR' : 'PRs') + '</summary>', '',
        ...table(rows.slice(preview)), '</details>', '',
      ] : []),
    ];
  }),
].join('\n');

// Prepare every output before touching a previous good render, then drop files that are no longer
// referenced (old hashes, removed projects).
outputs['README.md'] = readme;
outputs[BEST_PAGE] = bestPage;
for (const [relative, content] of Object.entries(outputs)) {
  const output = join(root, relative);
  mkdirSync(dirname(output), { recursive: true });
  const temporary = output + '.tmp';
  writeFileSync(temporary, content);
  renameSync(temporary, output);
}
const walk = dir => readdirSync(join(root, dir), { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? walk(dir + '/' + entry.name) : [dir + '/' + entry.name]);
for (const file of walk('dist')) if (!(file in outputs)) rmSync(join(root, file));
console.log('Built the profile from ' + activity.updatedAt + ' (' + Object.keys(outputs).length + ' files).');
