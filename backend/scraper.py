import time
from typing import Dict, Any, List
from urllib.parse import urljoin, urlparse
from bs4 import BeautifulSoup
import httpx

# Predefined headers to mimic a normal browser and avoid blocks
DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
    "Referer": "https://www.google.com/",
}

def clean_text(text: str) -> str:
    if not text:
        return ""
    return " ".join(text.split())

def is_internal_url(url: str, base_domain: str) -> bool:
    try:
        parsed = urlparse(url)
        # If relative URL, it's internal
        if not parsed.netloc:
            return True
        # Compare domains
        return parsed.netloc.replace("www.", "") == base_domain.replace("www.", "")
    except Exception:
        return False

async def scrape_url(url: str, custom_selector: str = None) -> Dict[str, Any]:
    start_time = time.time()
    
    # Ensure URL has a scheme
    if not url.startswith(("http://", "https://")):
        url = "https://" + url
        
    parsed_base = urlparse(url)
    base_domain = parsed_base.netloc
    base_url = f"{parsed_base.scheme}://{base_domain}"
    
    try:
        async with httpx.AsyncClient(headers=DEFAULT_HEADERS, follow_redirects=True, timeout=15.0) as client:
            response = await client.get(url)
            response_time = round(time.time() - start_time, 3)
            
            # If not HTML, we can't scrape it in detail
            content_type = response.headers.get("content-type", "")
            if "text/html" not in content_type:
                return {
                    "success": False,
                    "error": f"URL returned non-HTML content type: {content_type}",
                    "status_code": response.status_code,
                    "response_time": response_time,
                    "url": str(response.url)
                }
                
            html_content = response.text
            status_code = response.status_code
            actual_url = str(response.url)
            
    except httpx.HTTPError as e:
        return {
            "success": False,
            "error": f"HTTP request failed: {str(e)}",
            "response_time": round(time.time() - start_time, 3),
            "url": url
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"An unexpected error occurred: {str(e)}",
            "response_time": round(time.time() - start_time, 3),
            "url": url
        }

    soup = BeautifulSoup(html_content, "lxml")
    
    # --- 1. Basic Stats & Info ---
    page_size_kb = round(len(html_content) / 1024, 2)
    
    # --- 2. Title & Metadata Extraction ---
    # Title
    title = ""
    if soup.title and soup.title.string:
        title = clean_text(soup.title.string)
    elif soup.find("meta", property="og:title"):
        title = clean_text(soup.find("meta", property="og:title").get("content", ""))
        
    # Meta Description
    description = ""
    desc_tag = (
        soup.find("meta", attrs={"name": "description"}) or 
        soup.find("meta", attrs={"property": "og:description"}) or 
        soup.find("meta", attrs={"name": "twitter:description"})
    )
    if desc_tag:
        description = clean_text(desc_tag.get("content", ""))
        
    # Meta Keywords
    keywords = ""
    kw_tag = soup.find("meta", attrs={"name": "keywords"})
    if kw_tag:
        keywords = clean_text(kw_tag.get("content", ""))
        
    # Get all meta tags
    meta_tags = []
    for meta in soup.find_all("meta"):
        name = meta.get("name") or meta.get("property") or meta.get("http-equiv")
        content = meta.get("content")
        if name and content:
            meta_tags.append({"name": name, "content": content})
            
    # --- 3. Heading Structure ---
    headings = []
    for level in range(1, 7):
        for h in soup.find_all(f"h{level}"):
            h_text = clean_text(h.get_text())
            if h_text:
                headings.append({
                    "tag": f"H{level}",
                    "level": level,
                    "text": h_text
                })
                
    # --- 4. Links Extraction ---
    links = []
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        if not href or href.startswith(("#", "javascript:", "mailto:", "tel:")):
            continue
            
        full_href = urljoin(actual_url, href)
        text = clean_text(a.get_text()) or "[No Anchor Text]"
        is_internal = is_internal_url(full_href, base_domain)
        
        links.append({
            "href": full_href,
            "text": text,
            "type": "Internal" if is_internal else "External"
        })
        
    # --- 5. Images Extraction & Audit ---
    images = []
    for img in soup.find_all("img"):
        src = img.get("src", "").strip()
        if not src:
            continue
        full_src = urljoin(actual_url, src)
        alt = img.get("alt", None)
        title_attr = img.get("title", "")
        
        # Accessibility check
        has_alt = alt is not None
        alt_text = alt.strip() if has_alt else ""
        alt_warning = not has_alt or not alt_text
        
        images.append({
            "src": full_src,
            "alt": alt_text if has_alt else "[Missing Alt Tag]",
            "title": title_attr,
            "warning": alt_warning,
            "warning_type": "Missing Alt Tag" if not has_alt else ("Empty Alt Tag" if not alt_text else "")
        })

    # --- 6. Tables Extraction ---
    tables = []
    for table_idx, table in enumerate(soup.find_all("table")):
        table_data = []
        headers = []
        
        # Try to find headers
        thead = table.find("thead")
        if thead:
            header_cells = thead.find_all(["th", "td"])
            headers = [clean_text(cell.get_text()) for cell in header_cells]
        else:
            # Check first row
            first_row = table.find("tr")
            if first_row:
                cells = first_row.find_all(["th", "td"])
                # If they are th, or all bold, treat as headers
                if any(cell.name == "th" for cell in cells):
                    headers = [clean_text(cell.get_text()) for cell in cells]
                    
        # Find rows
        rows = table.find_all("tr")
        start_row_idx = 1 if headers and not thead else 0
        
        for tr in rows[start_row_idx:]:
            row_cells = tr.find_all(["td", "th"])
            if not row_cells:
                continue
            row_values = [clean_text(cell.get_text()) for cell in row_cells]
            table_data.append(row_values)
            
        # Fallback headers if not found
        if not headers and table_data:
            headers = [f"Column {i+1}" for i in range(len(table_data[0]))]
            
        tables.append({
            "id": table_idx + 1,
            "headers": headers,
            "rows": table_data,
            "total_rows": len(table_data),
            "total_cols": len(headers)
        })

    # --- 7. Custom CSS Selector Sandbox ---
    selector_matches = []
    if custom_selector:
        try:
            matched_elements = soup.select(custom_selector)
            for idx, elem in enumerate(matched_elements):
                # Get inner text, clean html, attributes
                elem_text = clean_text(elem.get_text())
                elem_html = str(elem)
                # Cap HTML size to avoid sending megabytes
                if len(elem_html) > 1000:
                    elem_html = elem_html[:1000] + "... (truncated)"
                
                selector_matches.append({
                    "id": idx + 1,
                    "text": elem_text,
                    "html": elem_html,
                    "tag": elem.name,
                    "attributes": {k: v for k, v in elem.attrs.items() if isinstance(v, (str, list))}
                })
        except Exception as e:
            selector_matches = [{"error": f"Invalid CSS selector: {str(e)}"}]

    return {
        "success": True,
        "url": actual_url,
        "base_url": base_url,
        "status_code": status_code,
        "response_time": response_time,
        "page_size_kb": page_size_kb,
        "html": html_content,
        "details": {
            "title": title,
            "description": description,
            "keywords": keywords,
            "meta_tags": meta_tags,
            "headings": headings,
            "links": links,
            "images": images,
            "tables": tables,
            "selector_matches": selector_matches
        }
    }
