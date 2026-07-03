import asyncio
import re
import httpx
from bs4 import BeautifulSoup
from urllib.parse import urljoin, urlparse
from typing import Dict, Any, List, Set
from scraper import DEFAULT_HEADERS, clean_text

# Regex definitions
EMAIL_REGEX = re.compile(r'[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,4}')

# A regex that matches common phone formats (e.g. +1 123 456 7890, (123) 456-7890, 123.456.7890, etc.)
PHONE_REGEX = re.compile(
    r'(?:\+?\d{1,4}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}'
)

# Avoid matching common number patterns like dates, page sizes, or CSS dimensions
FALSE_PHONE_PATTERNS = [
    re.compile(r'^\d{4}-\d{2}-\d{2}$'),  # Date YYYY-MM-DD
    re.compile(r'^\d{2}-\d{2}-\d{4}$'),  # Date DD-MM-YYYY
    re.compile(r'^\d+x\d+$'),            # Dimension e.g. 1024x768
    re.compile(r'^\d+(\.\d+)?(px|em|rem|%|kb|mb)$', re.I) # CSS/Unit size
]

CONTACT_KEYWORDS = [
    "about", "contact", "team", "privacy", "terms", "legal", 
    "careers", "jobs", "help", "support", "location", "office"
]

SOCIAL_DOMAINS = {
    "linkedin.com": "linkedin",
    "twitter.com": "twitter",
    "x.com": "twitter",
    "facebook.com": "facebook",
    "instagram.com": "instagram",
    "youtube.com": "youtube",
    "github.com": "github"
}

def clean_email(email: str) -> str:
    """Clean and validate emails to ignore assets/images and common placeholders."""
    email = email.strip().lower()
    
    # Ignore common false positive extensions
    ignored_exts = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".pdf", ".css", ".js", ".html", ".ico")
    if any(email.endswith(ext) for ext in ignored_exts):
        return ""
        
    # Ignore common placeholders
    ignored_placeholders = {
        "email@example.com", "yourname@domain.com", "info@yourdomain.com", 
        "user@company.com", "name@email.com", "sentry.io"
    }
    if email in ignored_placeholders:
        return ""
        
    return email

def clean_phone(phone: str) -> str:
    """Clean and validate phone numbers."""
    cleaned = phone.strip()
    
    # Remove excessive whitespace
    cleaned = re.sub(r'\s+', ' ', cleaned)
    
    # Check if matches false patterns
    if any(pat.match(cleaned) for pat in FALSE_PHONE_PATTERNS):
        return ""
        
    # Strip non-numeric to calculate length of actual digits
    digits_only = re.sub(r'\D', '', cleaned)
    if len(digits_only) < 7 or len(digits_only) > 15:
        return ""
        
    return cleaned

def is_internal_url(url: str, base_domain: str) -> bool:
    try:
        parsed = urlparse(url)
        if not parsed.netloc:
            return True
        return parsed.netloc.replace("www.", "") == base_domain.replace("www.", "")
    except Exception:
        return False

async def fetch_page(client: httpx.AsyncClient, url: str) -> str:
    try:
        response = await client.get(url, timeout=10.0)
        if response.status_code == 200 and "text/html" in response.headers.get("content-type", ""):
            return response.text
    except Exception:
        pass
    return ""

def extract_contacts_from_html(html: str, actual_url: str, base_domain: str) -> Dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")
    text_content = soup.get_text(separator=" ")
    
    # 1. Emails
    emails = set()
    for m in EMAIL_REGEX.findall(text_content):
        cleaned = clean_email(m)
        if cleaned:
            emails.add(cleaned)
            
    # Also scan mailto: links
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        if href.startswith("mailto:"):
            email_candidate = href.split("mailto:")[-1].split("?")[0]
            cleaned = clean_email(email_candidate)
            if cleaned:
                emails.add(cleaned)
                
    # 2. Phone Numbers
    phones = set()
    for m in PHONE_REGEX.findall(text_content):
        cleaned = clean_phone(m)
        if cleaned:
            phones.add(cleaned)
            
    # Also scan tel: links
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        if href.startswith("tel:"):
            phone_candidate = href.split("tel:")[-1].split("?")[0]
            cleaned = clean_phone(phone_candidate)
            if cleaned:
                phones.add(cleaned)
                
    # 3. Social Media Links
    socials = {}
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        if not href.startswith(("http://", "https://")):
            continue
        parsed_href = urlparse(href)
        domain = parsed_href.netloc.replace("www.", "")
        
        # Check against known social domains
        for s_dom, s_key in SOCIAL_DOMAINS.items():
            if s_dom in domain:
                # Keep the full social profile URL, clean query params
                clean_social_url = urljoin(href, parsed_href.path)
                # Avoid sharing the homepage of the social network itself
                if len(parsed_href.path.strip("/")) > 2:
                    socials[s_key] = clean_social_url
                    
    # 4. Addresses / Locations
    addresses = set()
    # Check <address> tags
    for addr in soup.find_all("address"):
        addr_text = clean_text(addr.get_text())
        if addr_text and len(addr_text) > 10:
            addresses.add(addr_text)
            
    # Scan for elements with class/id matching address or location
    for el in soup.find_all(class_=re.compile(r'address|location|office', re.I)):
        # Avoid huge containers
        text = clean_text(el.get_text())
        if text and 15 < len(text) < 150:
            # Simple check if there's text resembling an address (e.g. contains a digit)
            if any(char.isdigit() for char in text):
                addresses.add(text)
                
    return {
        "emails": list(emails),
        "phone_numbers": list(phones),
        "social_links": socials,
        "addresses": list(addresses)
    }

async def scrape_company_details(url: str) -> Dict[str, Any]:
    # Ensure scheme
    if not url.startswith(("http://", "https://")):
        url = "https://" + url
        
    parsed = urlparse(url)
    base_domain = parsed.netloc.replace("www.", "")
    base_scheme = parsed.scheme
    base_url = f"{base_scheme}://{parsed.netloc}"
    
    results = {
        "success": False,
        "url": url,
        "company_name": base_domain.split(".")[0].capitalize(),
        "logo": "",
        "description": "",
        "emails": [],
        "phone_numbers": [],
        "social_links": {},
        "addresses": [],
        "pages_scraped": []
    }
    
    async with httpx.AsyncClient(headers=DEFAULT_HEADERS, follow_redirects=True, timeout=12.0) as client:
        # Step 1: Get the homepage
        try:
            response = await client.get(url)
            if response.status_code != 200:
                results["error"] = f"Failed to reach company homepage. HTTP Status: {response.status_code}"
                return results
        except Exception as e:
            results["error"] = f"Failed to connect to website: {str(e)}"
            return results
            
        html = response.text
        actual_url = str(response.url)
        results["url"] = actual_url
        results["pages_scraped"].append(actual_url)
        
        soup = BeautifulSoup(html, "lxml")
        
        # Company Name
        title = ""
        if soup.title and soup.title.string:
            title = clean_text(soup.title.string)
            
        og_site_name = soup.find("meta", property="og:site_name")
        if og_site_name and og_site_name.get("content"):
            results["company_name"] = clean_text(og_site_name.get("content"))
        elif title:
            # Clean title to extract name (e.g. "Stripe | Payment Processing" -> "Stripe")
            delimiters = ["|", "-", "–", "—", ":"]
            name_candidate = title
            for delim in delimiters:
                if delim in name_candidate:
                    name_candidate = name_candidate.split(delim)[0]
            results["company_name"] = clean_text(name_candidate)
            
        # Description
        desc_tag = (
            soup.find("meta", attrs={"name": "description"}) or 
            soup.find("meta", attrs={"property": "og:description"})
        )
        if desc_tag and desc_tag.get("content"):
            results["description"] = clean_text(desc_tag.get("content"))
            
        # Logo / Favicon
        # Look for apple-touch-icon, shortcut icon, og:image
        logo_url = ""
        apple_icon = soup.find("link", rel=re.compile(r'apple-touch-icon', re.I))
        shortcut_icon = soup.find("link", rel=re.compile(r'^(shortcut\s+)?icon$', re.I))
        og_image = soup.find("meta", property="og:image")
        
        if apple_icon and apple_icon.get("href"):
            logo_url = apple_icon.get("href")
        elif shortcut_icon and shortcut_icon.get("href"):
            logo_url = shortcut_icon.get("href")
        elif og_image and og_image.get("content"):
            logo_url = og_image.get("content")
            
        if logo_url:
            results["logo"] = urljoin(actual_url, logo_url)
        else:
            # Fallback favicon
            results["logo"] = urljoin(actual_url, "/favicon.ico")
            
        # Extract contacts from homepage
        homepage_contacts = extract_contacts_from_html(html, actual_url, base_domain)
        
        emails_agg = set(homepage_contacts["emails"])
        phones_agg = set(homepage_contacts["phone_numbers"])
        socials_agg = homepage_contacts["social_links"]
        addresses_agg = set(homepage_contacts["addresses"])
        
        # Step 2: Find Contact/About links
        contact_pages = set()
        for a in soup.find_all("a", href=True):
            href = a["href"].strip()
            if not href or href.startswith(("#", "javascript:", "mailto:", "tel:")):
                continue
                
            full_href = urljoin(actual_url, href)
            # Remove url fragment
            clean_href = full_href.split("#")[0]
            
            # Check if internal
            if is_internal_url(clean_href, base_domain):
                # Check path keywords
                path = urlparse(clean_href).path.lower()
                text = clean_text(a.get_text()).lower()
                
                # Check if matches keywords
                if any(kw in path or kw in text for kw in CONTACT_KEYWORDS):
                    contact_pages.add(clean_href)
                    
        # Exclude homepage if it was added
        contact_pages.discard(actual_url)
        contact_pages.discard(base_url)
        contact_pages.discard(base_url + "/")
        
        # Limit the number of contact pages to scrape to avoid hammering the site
        pages_to_crawl = list(contact_pages)[:6]
        
        # Step 3: Crawl high-value contact pages concurrently
        tasks = [fetch_page(client, page_url) for page_url in pages_to_crawl]
        pages_html = await asyncio.gather(*tasks)
        
        # Step 4: Parse contact pages and merge results
        for page_url, page_html in zip(pages_to_crawl, pages_html):
            if page_html:
                results["pages_scraped"].append(page_url)
                contacts = extract_contacts_from_html(page_html, page_url, base_domain)
                
                # Merge lists
                emails_agg.update(contacts["emails"])
                phones_agg.update(contacts["phone_numbers"])
                addresses_agg.update(contacts["addresses"])
                
                # Update socials
                for s_key, s_val in contacts["social_links"].items():
                    if s_key not in socials_agg:
                        socials_agg[s_key] = s_val
                        
        # Finalize details
        results["emails"] = sorted(list(emails_agg))
        results["phone_numbers"] = sorted(list(phones_agg))
        results["social_links"] = socials_agg
        results["addresses"] = sorted(list(addresses_agg))
        results["success"] = True
        
    return results
