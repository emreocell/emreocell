# Profile artwork

The profile is one painted panel in the visual language of [emreocel.com](https://emreocel.com): a
blue sky with clouds and the chrome paper plane at the top, the night in the middle, and a sky with
the two hands at the bottom. It has a desktop layout (1200 px wide) and a separate mobile layout
(640 px wide, selected below a 680px viewport through the README's `picture` elements), and it is
delivered as a stack of seamless SVG slices, cut only where something is clickable or changes daily:

- the header sky (name, role, toolkit, clouds; static);
- the GitHub activity calendar (the only slice the daily refresh changes);
- the open-source header row: the totals ("OPEN SOURCE · 200+ MERGED PRS · 100+ PROJECTS") on the left
  and the "Best merged PRs" and "All merged PRs" buttons on the right;
- one row per featured project: logo, name and repository, up to four PR pills (git-merge icon and
  number) and an end pill, `+N` for the merged PRs that have no pill, or a plain `↗` when every PR is
  shown; both open the project's merged PRs on GitHub. The cells are percentages of the width (12.5%
  per pill, 4% edge) so desktop and mobile cut them identically;
- the footer sky with the hands and "Let's build it.", then the four contact buttons (Let's talk,
  emreocel.com, LinkedIn, the company wordmark).

The whole panel is one coordinate system: a single background gradient (`stops`) and the pictures
(`art`) are painted into every slice, translated, so the cuts are invisible. Every slice's root has
`preserveAspectRatio="none"`, so a browser that rounds a slice's box to whole pixels stretches it by a
fraction of a pixel instead of leaving a seam. A picture is embedded only in the slices where it is
visible; in particular the daily activity slice carries none, so the daily commit stays small. In the
README the slices are inline images with no whitespace between them, so they touch exactly. A
collapsed text version keeps all information, including every link, as copyable text.

GitHub shows SVGs through `<img>`: text inside them cannot be selected, nothing can be layered on
top of them and links inside an SVG are inert. That is why the buttons are separate images wrapped
in native links, and why the plain-text section exists.

## Edit and build

Requires Node.js 22 or newer. There are no npm dependencies or remote assets
required for a normal build.

```sh
node scripts/build.mjs
```

Edit `profile.config.json` for identity, copy, palette, links, the five core tools and the
open-source list (`openSource`: repository, display name, `logo` file in `assets/logos/` and the
list of merged PR numbers; add a number when another PR is merged). An entry can group further repositories of the same owner under one row with
`also` (`[{ "repository": "cdklabs/cdk-from-cfn", "prs": [1369, 1370] }]`): their PRs follow the main
repository's pills, and the row shows every repository name. Rows are ordered by hand. The two biography lines are
joined on desktop and arranged separately on mobile. Keep copy concise and inspect both layouts
after changing it. `opticalScale` balances wide logo shapes without altering their geometry.
Only entries with `"featured": true` get a row in the panel; the others appear in the plain-text
list. Add permanent selections to `best` with a repository, number and title. Projects without
a profile row appear under “More highlights”. The daily public search also supplies up to four
additional merges per dynamic project and one each from eight other repositories, ordered by
merge time. Awesome lists are excluded from those eight slots. Pinned selections never rotate out.
The build reads these rows from `data/contributions.json` and writes `best-prs.md`. `cta.title` is the footer line. `companyLogo` names the wordmark in `assets/brand/` that replaces the company name in the role line
and appears on the contact button. Layout and mesh drawing live in `scripts/build.mjs`.

Text is measured offline with real Manrope advances from `assets/fonts/manrope-metrics.json`
(for wrapping and for placing the wordmark right after "Full Stack Developer at"). The small
slices embed `assets/fonts/manrope-panel.woff2` (ASCII, weights 500-650) and only the header slice
embeds the full font. The mono labels use a Geist Mono subset, whose glyphs all advance 0.6 em. To regenerate the metrics, the panel font, or to re-trace a logo from a
transparent PNG, see `scripts/tools/` (Python with `fonttools` and `brotli`, plus `opencv-python`
for the trace); none of it runs in CI.

Generated files:

- `dist/activity.<hash>.svg`, `dist/activity-mobile.<hash>.svg` — the activity calendar, the only
  slice that changes with the daily refresh.
- `dist/panel/*.<hash>.svg` — every other slice, desktop and `-mobile`.
- `README.md` — the slices in order, the links around the buttons and the text equivalent, all
  generated from the same configuration and activity snapshot.
- `best-prs.md` — the "Best merged PRs" page.

The SVGs embed their fonts, logos, wordmark and pictures. They need no JavaScript, external font
request, statistics widget, animation or third-party image host. Each has an accessible label.
File names carry a hash of their content and the build deletes files that are no longer
referenced. This matters: GitHub's image proxy caches by URL but fetches from `raw` by path, and
`raw` serves a changed file under an unchanged name stale for several minutes, which would mix old
and new slices. A new name per content makes that impossible.

## Projects with many merged PRs

A project row has four PR cells and an end cell. The first four merged PRs get a pill; the end pill
shows `+N` (N = total PRs minus four) or `↗` when nothing is left over, and opens the GitHub search `is:pr author:<login> is:merged -user:<login> sort:updated-desc repo:<repository>`.

For a project with so many merges that editing the config after each one would be tedious, set
`"dynamic": true` on its `openSource` entry. `scripts/contributions.mjs` then lists its merged PR
numbers with the workflow's `GITHUB_TOKEN` into `data/contributions.json` (alongside totals and recent public merges), and the
build uses them, so a new merge only changes the count. The numbers left in the config are the
fallback when the snapshot is missing. Other projects keep their hand-written `prs` list.

A project with more PRs than pills can choose which ones get a pill with `"pin": [numbers]`: the
pinned PRs come first, in the listed order, and every other merged PR (including ones merged later)
only counts towards `+N`. Orca pins its four most substantial PRs, so each new merge there raises
`+1` to `+2`, `+3` and so on by itself. Without `pin`, the first four numbers in the list are shown.

```sh
node --test scripts/contributions.test.mjs
GITHUB_TOKEN=... node scripts/contributions.mjs
node scripts/build.mjs
```

## Headline totals

The totals line of the open-source header ("OPEN SOURCE · 200+ MERGED PRS · 100+ PROJECTS"; on mobile
"200+ PRS · 100+ PROJECTS") is not the sum of the rows below: the rows are a selection. `scripts/contributions.mjs` stores the real totals
in `data/contributions.json` (`totals`): every merged PR outside the owner's own repositories and the
number of distinct repositories they are in. The header shows them as a milestone, exact below 100
and rounded down to the nearest 50 above, so it grows by itself (`200+`, `250+`, ...). GitHub search
lists at most 1000 results, so beyond 1000 PRs the project count is a lower bound. Without a
snapshot the header falls back to the listed rows.

## Activity

`scripts/activity.mjs` queries GitHub's GraphQL contribution calendar using the
workflow-provided `GITHUB_TOKEN`. It stores only aggregate daily counts, dates,
the account login and the refresh timestamp in `data/activity.json`. It never
stores a token, repository name or private event detail.

The displayed total covers exactly **365 UTC calendar dates, including the
refresh date**. The first and last weeks may be partial. Empty cells remain
empty; the calendar never invents activity or displays dates after the snapshot.
Its five color levels use quantiles of the nonzero daily counts. The calendar
is a dated snapshot, refreshed daily, and aggregate visibility follows the
GitHub API's response.

```sh
node --test scripts/activity.test.mjs
GITHUB_TOKEN=... node scripts/activity.mjs
node scripts/build.mjs
```

Supply the token through your environment or secret manager; do not put an
actual token in a committed file or shell history. `PROFILE_LOGIN` can override
the fetcher's configured login for local debugging. The renderer rejects a
snapshot whose login differs from the profile configuration.

The workflow runs:

- Daily at approximately **03:17 UTC / 06:17 Europe/Istanbul**.
- When relevant source files change on `main`.
- On manual `workflow_dispatch`.

GitHub may delay scheduled runs. The visible timestamp always records the last
successful snapshot, so an interrupted schedule does not claim fresh data.

The fetcher checks the response, complete date range, weekday positions,
nonnegative integer counts and agreement between daily counts and the total.
An HTTP timeout, invalid response or inconsistent calendar fails the run before
publication. It writes its snapshot atomically only after validation. The build
prepares both SVGs and the README before writing them. The action commits the
data, artwork and best-PR page together only after all steps succeed, preserving the prior
published composition on failure.

Updates are serialized, actions are pinned to verified commits, write
permission is scoped to the update job, and publication uses an ordinary
fast-forward push. No personal access token or force push is needed.

## Assets and attribution

- [Manrope](../assets/fonts/README.md) — a local, subsetted variable font under
  the SIL Open Font License; Turkish characters are retained.
- [Geist Mono](../assets/fonts/README.md#geist-mono) — a small subset for the mono labels, under the
  SIL Open Font License.
- [Technology marks](../assets/icons/README.md) — authentic vector paths from
  Simple Icons, with primary logo sources and applicable license notices.
- [Site artwork](../assets/site/README.md) — the paper plane, small cloud and hands from emreocel.com,
  and the generated cloud strips of the header and footer skies.

All five marks retain their original geometry and sit on dark glass chips. Logo and font source pins, licenses and reproduction notes stay beside
their respective assets.

## Verification

Before publishing, inspect the desktop and mobile renders at actual README
widths, and render the README through GitHub's Markdown API to check sanitization
and image selection markup. The activity tests cover successful bounded
responses, padded weeks, malformed data, HTTP/GraphQL errors and preservation
of the previous snapshot when credentials are missing.

Reference: [GitHub profile README](https://docs.github.com/en/account-and-profile/how-tos/profile-customization/managing-your-profile-readme),
[GitHub Markdown rendering](https://github.com/github/markup), and
[GitHub GraphQL contribution calendar](https://docs.github.com/en/graphql/reference/users#contributioncalendar).
