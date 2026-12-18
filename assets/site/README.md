# Site artwork

Pictures embedded in the profile panel (as WebP data URIs, only in the slices where they show). They come from two places.

## From emreocel.com

Resized copies of the artwork of my own site ([emreocell/emreocel-site](https://github.com/emreocell/emreocel-site), `assets/img/`):

| File | Source | Size |
| --- | --- | --- |
| `plane-chrome.webp` | `plane-chrome.webp` (the chrome paper plane) | 760×367 |
| `cloud-puff.webp` | `cloud-c.webp` (the small cloud next to the plane) | 520×214 |
| `hand-left.webp`, `hand-right.webp` | `hand-left.webp`, `hand-right.webp` (the footer hands) | 1337×490, 1388×481 |

## Generated skies

Made for this profile with the OpenAI Images API (`gpt-image-2.6-sunburst`, 1536×1024, quality high). Only the cloud rows are kept as pictures; the plain sky and navy above and below them are drawn as SVG gradients from the same picture's row colours (`SKY` in `scripts/build.mjs` and the footer stops), so the soft edges of the strips disappear into them.

- `hero-clouds.webp` (1536×268): the header's cumulus clouds, which darken into navy by themselves. Generated as an edit of a screenshot of the site's header with the prompt asking for the same sky and clouds with no text, interface or plane. Rows 330–560 are kept as they are; the shadowed rows 560–710 are resized to a quarter of their height (38 rows) so the header stays short while the lit clouds keep their shape. The alpha fades in over the top 22 rows and out over the bottom 22.
- `foot-clouds.webp` (1536×170): rows 745–915 of a generated footer sky, the clouds behind the contact buttons. The alpha fades in over the first 40 rows.

To recut a strip, keep the generated original, crop it with Pillow and save it as WebP (quality ~86, method 6), then update its size in `ART_SIZE` and the row mapping in `scripts/build.mjs`.
