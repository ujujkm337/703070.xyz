# 703070.xyz

Portfolio and live subdomain dashboard for `703070.xyz`.

The site pulls every A/AAAA/CNAME subdomain from Cloudflare DNS, probes HTTPS status/title/description, keeps only sites that answer with HTTP 200, and deploys a static page to GitHub Pages every 6 hours (plus on pushes and manual runs).

## Structure

- `site/` — static HTML/CSS/JS (no build step)
- `scripts/build_portfolio.py` — Cloudflare DNS discovery + probes, writes `dist/subdomains.json`
- `scripts/meta.json` — curated titles, descriptions, tags, icons and ordering; unknown subdomains are added automatically
- `.github/workflows/deploy.yml` — scheduled build and deploy to `gh-pages`

## Secrets

- `CF_API_TOKEN` — Cloudflare API token with `Zone → DNS → Read` for `703070.xyz`
