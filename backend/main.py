import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional

from scraper import scrape_url
from crawler import AsyncCrawler
from company_extractor import scrape_company_details

app = FastAPI(
    title="ScrapeMaster Pro API",
    description="Backend API for crawling and scraping pages",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Schemas ───────────────────────────────────────────────────────────────────

class ScrapeRequest(BaseModel):
    url: str = Field(..., description="The URL of the website to scrape")
    custom_selector: Optional[str] = Field(None)

class CrawlRequest(BaseModel):
    url: str = Field(..., description="The seed URL to start crawling from")
    max_pages: Optional[int] = Field(15, ge=1, le=50)
    max_depth: Optional[int] = Field(2, ge=1, le=4)

class CompanyRequest(BaseModel):
    url: str = Field(..., description="The URL of the company website to extract details from")

class BulkCompanyRequest(BaseModel):
    url: str = Field(..., description="The URL of the list/career page containing company links")
    limit: Optional[int] = Field(10, ge=1, le=30)

class SmartCompanyRequest(BaseModel):
    url: str = Field(..., description="Any URL — company site or career/directory page")
    limit: Optional[int] = Field(10, ge=1, le=30)

# ── Basic Routes ──────────────────────────────────────────────────────────────

@app.get("/api/health")
async def health_check():
    return {"status": "healthy", "service": "ScrapeMaster Pro API"}

@app.post("/api/scrape")
async def handle_scrape(req: ScrapeRequest):
    url_str = req.url.strip()
    if not url_str:
        raise HTTPException(status_code=400, detail="URL cannot be empty")
    result = await scrape_url(url_str, custom_selector=req.custom_selector)
    return result

@app.post("/api/crawl")
async def handle_crawl(req: CrawlRequest):
    url_str = req.url.strip()
    if not url_str:
        raise HTTPException(status_code=400, detail="URL cannot be empty")
    crawler = AsyncCrawler(
        start_url=url_str,
        max_pages=req.max_pages or 15,
        max_depth=req.max_depth or 2
    )
    results = await crawler.start()
    return {
        "success": True,
        "seed_url": crawler.start_url,
        "base_url": crawler.base_url,
        "pages_crawled_count": len(results),
        "results": results
    }

@app.post("/api/company")
async def handle_company(req: CompanyRequest):
    url_str = req.url.strip()
    if not url_str:
        raise HTTPException(status_code=400, detail="URL cannot be empty")
    result = await scrape_company_details(url_str)
    return result

# ── Bulk Company Extractor ────────────────────────────────────────────────────

@app.post("/api/company/bulk")
async def handle_company_bulk(req: BulkCompanyRequest):
    import asyncio, re, urllib.parse
    from bs4 import BeautifulSoup
    from browser_fetcher import smart_fetch, discover_card_links, get_root_domain, IGNORED_ROOTS

    url_str = req.url.strip()
    if not url_str:
        raise HTTPException(status_code=400, detail="URL cannot be empty")

    limit = min(req.limit or 10, 30)

    # Step 1: Fetch seed page (Playwright for JS sites, httpx for static)
    seed_fetch = await smart_fetch(url_str)
    if not seed_fetch.get("success") or not seed_fetch.get("html"):
        raise HTTPException(
            status_code=400,
            detail=f"Failed to load the page: {seed_fetch.get('error', 'unknown error')}"
        )

    html = seed_fetch["html"]
    renderer = seed_fetch.get("renderer", "httpx")

    # Step 2: Generalised card discovery (works for any portal)
    card_links = discover_card_links(html, url_str)

    if not card_links:
        return {
            "success": True,
            "seed_url": url_str,
            "renderer": renderer,
            "companies_found": 0,
            "results": [],
            "note": "No company card links were discovered on this page."
        }

    card_list = card_links[:limit]

    # Step 3: Concurrently scrape each card's detail page
    semaphore = asyncio.Semaphore(3)
    parsed_seed = urllib.parse.urlparse(url_str)
    seed_host = parsed_seed.hostname or ""
    seed_root = get_root_domain(seed_host)

    async def process_card(card_url: str) -> dict:
        async with semaphore:
            try:
                # Fetch the card detail page
                card_fetch = await smart_fetch(card_url)
                if not card_fetch.get("success") or not card_fetch.get("html"):
                    return {"success": False, "url": card_url, "error": "Failed to load card page"}

                card_html = card_fetch["html"]
                card_soup = BeautifulSoup(card_html, "lxml")

                # Extract company name from <title>
                raw_title = card_fetch.get("title") or ""
                if not raw_title:
                    t = card_soup.find("title")
                    raw_title = t.get_text() if t else ""
                name_part = re.split(r'\b(?:is|are|was|for)?\s*hiring\b', raw_title, flags=re.IGNORECASE)[0]
                name_part = re.split(r'\b(?:is|are|was|for)?\s*looking\b', name_part, flags=re.IGNORECASE)[0]
                company_name = name_part.split("|")[0].split(" - ")[0].split("–")[0].strip()

                # Meta description
                meta_desc = ""
                m = card_soup.find("meta", attrs={"name": "description"})
                if m:
                    meta_desc = m.get("content", "").strip()

                # Strip boilerplate for clean text
                for tag in card_soup(["header", "footer", "nav", "aside", "script", "style"]):
                    tag.decompose()
                for tag in card_soup.find_all(True):
                    if not hasattr(tag, "attrs") or tag.attrs is None:
                        continue
                    tid = str(tag.attrs.get("id") or "").lower()
                    tcls = " ".join(tag.attrs.get("class") or []).lower()
                    if any(kw in tid or kw in tcls for kw in ["footer", "header", "navbar", "sidebar", "menu", "cookie", "banner"]):
                        tag.decompose()

                clean_text = card_soup.get_text(separator=" ", strip=True)

                # Extract emails & phones from card page
                card_emails = list(dict.fromkeys(
                    re.findall(r'[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}', clean_text)
                ))
                card_phones = list(dict.fromkeys(
                    re.findall(r'(?:\+?\d{1,3}[\s.\-]?)?(?:\(?\d{2,4}\)?[\s.\-]?){2,}\d{4,}', clean_text)
                ))

                # Extract logo
                card_logo = ""
                for img in card_soup.find_all("img"):
                    if not hasattr(img, "attrs") or img.attrs is None:
                        continue
                    src = img.attrs.get("src", "")
                    if not src:
                        continue
                    src_l = src.lower()
                    cls_l = " ".join(img.attrs.get("class") or []).lower()
                    alt_l = (img.attrs.get("alt") or "").lower()
                    if any(kw in src_l or kw in cls_l or kw in alt_l for kw in ["logo", "brand"]):
                        card_logo = urllib.parse.urljoin(card_url, src)
                        break

                # Look for external company website on the card page
                company_website = None
                for a in BeautifulSoup(card_html, "lxml").find_all("a", href=True):
                    h = a["href"].strip()
                    if not h or h.startswith(("#", "javascript:", "mailto:", "tel:")):
                        continue
                    full = urllib.parse.urljoin(card_url, h)
                    fp = urllib.parse.urlparse(full)
                    ext_host = fp.hostname or ""
                    ext_root = get_root_domain(ext_host)
                    if (ext_root and ext_root != seed_root
                            and ext_root not in IGNORED_ROOTS
                            and fp.scheme in ("http", "https")):
                        company_website = f"{fp.scheme}://{ext_host}"
                        break

                # Supplement with external company site if found
                site_emails, site_phones, socials, site_logo, site_desc = [], [], {}, "", ""
                if company_website:
                    try:
                        res = await scrape_company_details(company_website)
                        if res and res.get("success"):
                            site_emails = res.get("emails", [])
                            site_phones = res.get("phone_numbers", [])
                            socials     = res.get("social_links", {})
                            site_logo   = res.get("logo", "")
                            site_desc   = res.get("description", "")
                    except Exception:
                        pass

                # Merge results
                final_emails = list(dict.fromkeys(card_emails + site_emails))
                final_phones = list(dict.fromkeys(card_phones + site_phones))

                return {
                    "success": True,
                    "url": company_website or card_url,
                    "company_name": company_name or "Unknown Company",
                    "logo": site_logo or card_logo,
                    "description": site_desc or meta_desc or "No description available.",
                    "emails": final_emails,
                    "phone_numbers": final_phones,
                    "social_links": socials,
                    "addresses": [],
                    "pages_scraped": [card_url] + ([company_website] if company_website else [])
                }

            except Exception as exc:
                return {"success": False, "url": card_url, "error": str(exc)}

    results = await asyncio.gather(*[process_card(c) for c in card_list])
    successful = [r for r in results if r.get("success")]

    return {
        "success": True,
        "seed_url": url_str,
        "renderer": renderer,
        "companies_found": len(card_list),
        "results": successful
    }

# ── Smart Auto-Detect Endpoint ────────────────────────────────────────────────

@app.post("/api/company/smart")
async def handle_company_smart(req: SmartCompanyRequest):
    """
    Auto-detect endpoint:
      - Fetches the page (with Playwright if JS-heavy).
      - Runs generalised card discovery.
      - If 3+ cards found → directory mode (bulk extraction).
      - Otherwise → single company extraction.
    """
    from browser_fetcher import smart_fetch, discover_card_links

    url_str = req.url.strip()
    if not url_str:
        raise HTTPException(status_code=400, detail="URL cannot be empty")

    fetch = await smart_fetch(url_str)
    if not fetch.get("success") or not fetch.get("html"):
        raise HTTPException(
            status_code=400,
            detail=f"Failed to load page: {fetch.get('error', 'unknown error')}"
        )

    cards = discover_card_links(fetch["html"], url_str)

    if len(cards) < 3:
        # Single company
        result = await scrape_company_details(url_str)
        return {
            "mode": "single",
            "success": result.get("success", False),
            "seed_url": url_str,
            "companies_found": 1 if result.get("success") else 0,
            "results": [result] if result.get("success") else [],
            "error": result.get("error")
        }

    # Directory mode
    bulk_req = BulkCompanyRequest(url=url_str, limit=req.limit)
    bulk_result = await handle_company_bulk(bulk_req)
    bulk_result["mode"] = "directory"
    return bulk_result


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
