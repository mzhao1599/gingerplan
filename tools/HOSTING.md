# Hosting Gingerplan

Gingerplan is a static site with no server code and no uploads: the roof solve, the 3D view and the print pages are
all made in the browser. Share links carry the shape in the #fragment, which never reaches the host. `node tools/release.mjs` builds `dist/`. Upload `dist/` as is. `bash tools/deploy.sh` publishes
to GitHub Pages (repo `mzhao1599/gingerplan`, branch `gh-pages`), served at https://maxzhao.us/gingerplan/.

## Releases

- Bump `VERSION` in `index.html` for every deploy. A VERSION that was already released with other bytes is refused
  (ledger: `tools/releases.json`, commit it with the release).
- `dist/index.html` is the only file that changes between releases. Every module of a release lives in
  `dist/r/<VERSION>/`, so a page opened on an older release keeps loading its own files.
- Build on top of the last deployed `dist/` so older `r/<V>/` folders stay.

## Headers

| Path | Header wanted | Why |
|---|---|---|
| `/`, `/index.html` | `Cache-Control: no-cache` | the switch to a new release |
| `/r/*` | `Cache-Control: public, max-age=31536000, immutable` | released files never change |

`release.mjs` writes these as `dist/_headers` and adds `.nojekyll`. Only some hosts read `_headers` (Netlify,
Cloudflare Pages). **GitHub Pages ignores it** and sends `Cache-Control: max-age=600` for every file, so there:

- a new release reaches a visitor within about 10 minutes (their cached `index.html` expires), not at once;
- `r/<VERSION>/` files are re-checked every 10 minutes instead of cached for a year. They are still never mixed
  across releases, because each release has its own path; only the caching is weaker.

`tools/serve.py --prod` sends the wanted headers, so a local release check shows the Netlify/Cloudflare behaviour,
not GitHub Pages'.

## Outside requests

One: three.js 0.170.0 from cdn.jsdelivr.net (pinned in the import map in `index.html`) for the 3D preview. It is loaded
lazily: if it fails, the page says the 3D preview is unavailable and the plan, templates and share links still work.

## Local

- dev: `python3 tools/serve.py 8823` (no-cache on code, the `?v=` import map)
- release check: `node tools/release.mjs --out /tmp/gp-dist --ledger /tmp/gp-ledger.json && python3 tools/serve.py 8824 /tmp/gp-dist --prod`
  (a scratch `--ledger` keeps a test build from recording the VERSION in `tools/releases.json`)
- tests: `node test/check.mjs`, `node test/app.mjs`, `node test/fuzz.mjs 2400 1` (or `npm test`)
- `?og` turns the page into the 1200 x 630 social card; `og.png` is a headless screenshot of it. It is one card for
  every link: a static host cannot draw a card per shared shape.
