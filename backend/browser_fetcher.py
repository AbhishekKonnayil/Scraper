"""
browser_fetcher.py
Headless-browser page fetcher using Playwright.
Falls back to httpx if Playwright is unavailable.
"""
import asyncio
import re
import urllib.parse
from bs4 import BeautifulSoup

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
}

# ─── Playwright helpers ───────────────────────────────────────────────────────

_playwright_ok: bool | None = None  # None = not yet tested

async def _test_playwright() -> bool:
    global _playwright_ok
    if _playwright_ok is not None:
        return _playwright_ok
    try:
        from playwright.async_api import async_playwright  # noqa: F401
        _playwright_ok = True
    except ImportError:
        _playwright_ok = False
    return _playwright_ok


async def fetch_with_playwright(url: str, wait_ms: int = 3000) -> dict:
    """
    Launch a headless Chromium, navigate to *url*, wait for network idle,
    return {'html': str, 'links': list[str], 'title': str}.
    """
    from playwright.async_api import async_playwright, TimeoutError as PWTimeout
    try:
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(
                headless=True,
                args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
            )
            page = await browser.new_page(
                user_agent=DEFAULT_HEADERS["User-Agent"],
                extra_http_headers={"Accept-Language": "en-US,en;q=0.9"},
            )
            await page.goto(url, wait_until="networkidle", timeout=20_000)
            await page.wait_for_timeout(wait_ms)
            html = await page.content()
            title = await page.title()
            # collect all hrefs visible in the DOM after rendering
            links = await page.eval_on_selector_all(
                "a[href]",
                "els => els.map(e => e.getAttribute('href'))"
            )
            await browser.close()
            return {"html": html, "title": title, "links": links, "success": True}
    except Exception as e:
        return {"html": "", "title": "", "links": [], "success": False, "error": str(e)}


# ─── httpx fallback ───────────────────────────────────────────────────────────

async def fetch_with_httpx(url: str) -> dict:
    import httpx
    try:
        async with httpx.AsyncClient(
            headers=DEFAULT_HEADERS, follow_redirects=True, timeout=15.0
        ) as client:
            r = await client.get(url)
            if "text/html" not in r.headers.get("content-type", ""):
                return {"html": "", "title": "", "links": [], "success": False, "error": "Not HTML"}
            html = r.text
            soup = BeautifulSoup(html, "lxml")
            title = soup.title.string.strip() if soup.title else ""
            links = [a["href"] for a in soup.find_all("a", href=True)]
            return {"html": html, "title": title, "links": links, "success": True}
    except Exception as e:
        return {"html": "", "title": "", "links": [], "success": False, "error": str(e)}


# ─── Smart fetch: try Playwright, fall back to httpx ─────────────────────────

async def smart_fetch(url: str) -> dict:
    """
    Try Playwright first; fall back to httpx on failure or unavailability.
    Always returns: {'html', 'title', 'links', 'success', 'renderer'}
    """
    if await _test_playwright():
        result = await fetch_with_playwright(url)
        if result.get("success") and len(result["html"]) > 500:
            result["renderer"] = "playwright"
            return result
    # fallback
    result = await fetch_with_httpx(url)
    result["renderer"] = "httpx"
    return result


# ─── Card link discovery ──────────────────────────────────────────────────────

BOILERPLATE_TAGS = {"header", "footer", "nav", "aside"}
BOILERPLATE_IDS  = {"header", "footer", "nav", "menu", "navbar", "sidebar"}
BOILERPLATE_CLASSES = {"header", "footer", "nav", "menu", "navbar", "sidebar"}

IGNORED_ROOTS = {
    "facebook.com", "twitter.com", "x.com", "linkedin.com", "instagram.com",
    "youtube.com", "github.com", "pinterest.com", "reddit.com", "tiktok.com",
    "medium.com", "discord.gg", "t.me", "google.com", "apple.com",
    "microsoft.com", "wordpress.org", "wix.com", "squarespace.com",
    "greenhouse.io", "lever.co", "workable.com", "ashbyhq.com",
    "bamboohr.com", "crunchbase.com", "pitchbook.com", "ycombinator.com",
    "wellfound.com", "workatastartup.com", "angellist.com",
    "apps.apple.com", "play.google.com",
}

GENERIC_TEXTS = {
    "terms", "privacy", "about", "contact", "support", "help", "faq", "blog",
    "login", "signin", "signup", "register", "home", "pricing", "legal",
    "security", "press", "careers", "jobs", "next", "prev", "previous",
    "read more", "see more", "view all", "load more",
}

EXCLUDED_PATH_EXACT = {
    "/privacy", "/terms", "/about", "/contact", "/login", "/signup",
    "/blog", "/blogs", "/news", "/announcements", "/events",
    "/jobs", "/careers", "/submit", "/rss", "/sitemap",
}


def get_root_domain(host: str) -> str:
    h = host.lower().lstrip("www.")
    parts = h.split(".")
    if len(parts) >= 3 and parts[-2] in {"co", "com", "net", "org", "gov", "edu", "ac"}:
        return ".".join(parts[-3:])
    if len(parts) >= 2:
        return ".".join(parts[-2:])
    return h


def _is_boilerplate(tag) -> bool:
    if tag.name in BOILERPLATE_TAGS:
        return True
    tid = str(tag.get("id", "")).lower()
    tcls = [c.lower() for c in (tag.get("class") or [])]
    if tid in BOILERPLATE_IDS:
        return True
    if any(c in BOILERPLATE_CLASSES for c in tcls):
        return True
    if tid.startswith("nav-") or any(c.startswith("nav-") for c in tcls):
        return True
    return False


def discover_card_links(html: str, seed_url: str, all_hrefs: list[str] | None = None) -> list[str]:
    """
    Given a rendered HTML page and its seed URL, return a deduplicated list
    of internal links that look like individual company / job card pages.

    Strategy (generalised — works for any career/directory portal):
      1. Exclude links inside <header>, <footer>, <nav> or similar boilerplate.
      2. Exclude known generic anchor texts (About, Login, Privacy…).
      3. Exclude known excluded path prefixes (/blog, /news…).
      4. Among remaining links, score each path:
           - Earns points for being a DEEP path (≥2 segments)
           - Loses points for containing stop-words in path segments
      5. Cluster paths by their PREFIX (common directory base).
         The prefix with the most children wins; its children become the cards.
      6. Fall back: any deep internal link not in excluded paths.
    """
    parsed_seed = urllib.parse.urlparse(seed_url)
    seed_host = parsed_seed.hostname or ""
    seed_root = get_root_domain(seed_host)

    soup = BeautifulSoup(html, "lxml")

    # Collect valid candidates
    candidates: dict[str, str] = {}   # url -> anchor text

    for a in soup.find_all("a", href=True):
        raw = a["href"].strip()
        if not raw or raw.startswith(("javascript:", "mailto:", "tel:", "#")):
            continue

        # boilerplate ancestry check
        in_boilerplate = False
        for p in a.parents:
            if hasattr(p, "name") and p.name and _is_boilerplate(p):
                in_boilerplate = True
                break
        if in_boilerplate:
            continue

        full_url = urllib.parse.urljoin(seed_url, raw)
        fp = urllib.parse.urlparse(full_url)

        # must be same root domain
        link_host = fp.hostname or ""
        link_root = get_root_domain(link_host)
        if link_root != seed_root:
            continue

        path = fp.path.lower().rstrip("/")
        # exact excluded
        if path in EXCLUDED_PATH_EXACT:
            continue
        # path that IS the seed itself
        if full_url.split("?")[0] == seed_url.split("?")[0]:
            continue

        text = " ".join(a.get_text().split()).lower()
        if text in GENERIC_TEXTS:
            continue
        if any(phrase in text for phrase in ("cookie policy", "terms of service", "privacy policy")):
            continue

        # must have at least 2 path segments (e.g. /companies/acme)
        segs = [s for s in path.split("/") if s]
        if len(segs) < 2:
            continue

        candidates[full_url] = text

    if not candidates:
        return []

    # ── Cluster by first two path segments to find the dominant directory ──
    prefix_groups: dict[str, list[str]] = {}
    for url in candidates:
        fp = urllib.parse.urlparse(url)
        segs = [s for s in fp.path.split("/") if s]
        if len(segs) >= 2:
            prefix = "/" + segs[0]
            prefix_groups.setdefault(prefix, []).append(url)

    if prefix_groups:
        # pick the prefix with the most entries
        best_prefix = max(prefix_groups, key=lambda p: len(prefix_groups[p]))
        group = prefix_groups[best_prefix]
        # Only use this group if it's meaningfully populated
        if len(group) >= 3:
            return list(dict.fromkeys(group))   # preserve insertion order

    # Fallback: return all candidates sorted by path depth
    return list(dict.fromkeys(
        sorted(candidates.keys(), key=lambda u: -len(urllib.parse.urlparse(u).path.split("/")))
    ))
    