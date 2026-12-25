#!/usr/bin/env python3
"""Discover subdomains in Cloudflare and build the static portfolio site."""

import concurrent.futures
import datetime
import html
import json
import os
import re
import shutil
import sys
import time
from pathlib import Path

import requests
import urllib3

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = ROOT / "site"
DIST_DIR = ROOT / "dist"
META_PATH = ROOT / "scripts" / "meta.json"

CF_API = "https://api.cloudflare.com/client/v4"
ZONE_NAME = os.environ.get("CF_ZONE_NAME", "703070.xyz")
ZONE_ID = os.environ.get("CF_ZONE_ID", "")
TOKEN = os.environ.get("CF_API_TOKEN", "").strip()

# Hostnames we never list in the portfolio (apex and www alias)
EXCLUDED = {"703070.xyz", "www.703070.xyz"}


def api_get(path, params=None):
    resp = requests.get(
        f"{CF_API}{path}",
        params=params or {},
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
        timeout=30,
    )
    resp.raise_for_status()
    payload = resp.json()
    if not payload.get("success"):
        raise RuntimeError(f"Cloudflare API error: {payload.get('errors')}")
    return payload


def get_zone_id():
    global ZONE_ID
    if ZONE_ID:
        return ZONE_ID
    payload = api_get("/zones", {"name": ZONE_NAME})
    results = payload.get("result", [])
    if not results:
        raise RuntimeError(f"Zone {ZONE_NAME} not found for this token")
    ZONE_ID = results[0]["id"]
    return ZONE_ID


def fetch_records(zone_id):
    records = []
    page = 1
    while True:
        payload = api_get(f"/zones/{zone_id}/dns_records", {"per_page": 100, "page": page})
        batch = payload.get("result", [])
        records.extend(batch)
        info = payload.get("result_info", {})
        total_pages = info.get("total_pages", 1)
        if page >= total_pages or not batch:
            break
        page += 1
    return records


def collect_domains(records):
    grouped = {}
    for rec in records:
        rtype = rec.get("type")
        if rtype not in ("A", "AAAA", "CNAME"):
            continue
        name = rec.get("name", "").rstrip(".").lower()
        if not name or name in EXCLUDED:
            continue
        if not name.endswith("." + ZONE_NAME):
            continue
        entry = grouped.setdefault(
            name,
            {"host": name, "recordTypes": set(), "targets": []},
        )
        entry["recordTypes"].add(rtype)
        content = rec.get("content", "")
        if content and content not in entry["targets"]:
            entry["targets"].append(content)
    return grouped


def extract_title(text):
    match = re.search(r"<title[^>]*>(.*?)</title>", text, flags=re.IGNORECASE | re.DOTALL)
    if not match:
        return ""
    title = html.unescape(re.sub(r"\s+", " ", match.group(1))).strip()
    return title[:140]


def extract_description(text):
    patterns = [
        r'<meta[^>]+(?:name|property)=["\'](?:description|og:description)["\'][^>]+content=["\']([^"\']+)',
        r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:name|property)=["\'](?:description|og:description)["\']',
    ]
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE | re.DOTALL)
        if match:
            desc = html.unescape(re.sub(r"\s+", " ", match.group(1))).strip()
            if desc:
                return desc[:220]
    return ""


def probe(host):
    url = f"https://{host}/"
    started = time.time()
    result = {
        "httpStatus": 0,
        "latencyMs": None,
        "title": "",
        "description": "",
        "status": "offline",
    }
    try:
        resp = requests.get(
            url,
            timeout=8,
            allow_redirects=True,
            verify=False,
            headers={
                "User-Agent": "Mozilla/5.0 (compatible; 703070-portfolio/1.0; +https://703070.xyz)",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            },
        )
        elapsed = int((time.time() - started) * 1000)
        result["httpStatus"] = resp.status_code
        result["latencyMs"] = elapsed
        if 200 <= resp.status_code < 400:
            result["status"] = "online"
        elif 400 <= resp.status_code < 500:
            result["status"] = "warn"
        else:
            result["status"] = "offline"
        content_type = resp.headers.get("content-type", "")
        if "text/html" in content_type or "<html" in resp.text[:500].lower():
            result["title"] = extract_title(resp.text[:200000])
            result["description"] = extract_description(resp.text[:200000])
    except requests.RequestException as exc:
        result["latencyMs"] = int((time.time() - started) * 1000)
        result["error"] = type(exc).__name__
    return result


def guess_kind(targets, record_types):
    joined = " ".join(targets).lower()
    if "cfargotunnel.com" in joined:
        return "Cloudflare Tunnel"
    if "github.io" in joined:
        return "GitHub Pages"
    if "workers.dev" in joined:
        return "Cloudflare Worker"
    if "homeserver" in joined or "tail" in joined:
        return "Home server"
    if "CNAME" in record_types:
        return "CNAME"
    return "Server"


def main():
    if not TOKEN:
        print("CF_API_TOKEN is required", file=sys.stderr)
        sys.exit(1)

    meta = {}
    if META_PATH.exists():
        meta = json.loads(META_PATH.read_text(encoding="utf-8"))

    zone_id = get_zone_id()
    records = fetch_records(zone_id)
    grouped = collect_domains(records)
    print(f"Found {len(grouped)} hostnames in {ZONE_NAME}")

    hosts = sorted(grouped.keys())
    probes = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        future_map = {pool.submit(probe, host): host for host in hosts}
        for fut in concurrent.futures.as_completed(future_map):
            host = future_map[fut]
            try:
                probes[host] = fut.result()
            except Exception as exc:  # pragma: no cover - defensive
                probes[host] = {"status": "offline", "httpStatus": 0, "latencyMs": None, "error": str(exc)}

    domains = []
    generated_at = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()
    for host in hosts:
        sub = host[: -(len(ZONE_NAME) + 1)]
        info = grouped[host]
        probe_data = probes.get(host, {})
        # Portfolio only lists sites that currently answer with HTTP 200
        if probe_data.get("httpStatus") != 200:
            continue
        custom = meta.get(sub, {})
        record_types = sorted(info["recordTypes"])
        targets = info["targets"]
        kind = custom.get("kind") or guess_kind(targets, record_types)

        title = custom.get("title") or probe_data.get("title") or sub.replace("-", " ").title()
        description = (
            custom.get("description")
            or probe_data.get("description")
            or f"Поддомен {host}: {kind}."
        )
        tags = custom.get("tags") or [kind]
        icon = custom.get("icon") or re.sub(r"[^A-Za-z0-9]", "", sub)[:2].upper() or "•"

        domains.append(
            {
                "host": host,
                "sub": sub,
                "url": f"https://{host}/",
                "title": title,
                "description": description,
                "tags": tags,
                "icon": icon,
                "kind": kind,
                "recordTypes": record_types,
                "target": ", ".join(targets),
                "status": probe_data.get("status", "offline"),
                "httpStatus": probe_data.get("httpStatus", 0),
                "latencyMs": probe_data.get("latencyMs"),
                "checkedAt": generated_at,
                "order": custom.get("order", 999),
            }
        )

    domains.sort(key=lambda d: (d["order"], d["host"]))
    for d in domains:
        d.pop("order", None)

    online = sum(1 for d in domains if d["status"] == "online")
    payload = {
        "generatedAt": generated_at,
        "zone": ZONE_NAME,
        "count": len(domains),
        "online": online,
        "domains": domains,
    }

    if DIST_DIR.exists():
        shutil.rmtree(DIST_DIR)
    shutil.copytree(SITE_DIR, DIST_DIR)
    (DIST_DIR / "subdomains.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (DIST_DIR / ".nojekyll").write_text("", encoding="utf-8")
    (DIST_DIR / "CNAME").write_text(ZONE_NAME + "\n", encoding="utf-8")

    print(f"Built portfolio: {len(domains)} domains with HTTP 200 -> {DIST_DIR}")
    for d in domains:
        print(f"  {d['status']:7} {d['httpStatus']:>3}  {d['host']}")


if __name__ == "__main__":
    main()
