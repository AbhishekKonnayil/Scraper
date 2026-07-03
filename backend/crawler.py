import asyncio
from typing import Dict, Any, List, Set
from urllib.parse import urljoin, urlparse
from bs4 import BeautifulSoup
import httpx
import time

from scraper import DEFAULT_HEADERS, is_internal_url, clean_text

class AsyncCrawler:
    def __init__(self, start_url: str, max_pages: int = 15, max_depth: int = 2):
        # Clean start_url
        if not start_url.startswith(("http://", "https://")):
            start_url = "https://" + start_url
            
        self.start_url = start_url
        self.max_pages = min(max_pages, 50)  # Safe upper bound
        self.max_depth = min(max_depth, 4)   # Safe upper bound
        
        parsed = urlparse(start_url)
        self.base_domain = parsed.netloc
        self.base_scheme = parsed.scheme
        self.base_url = f"{self.base_scheme}://{self.base_domain}"
        
        self.visited: Set[str] = set()
        self.results: List[Dict[str, Any]] = []
        self.lock = asyncio.Lock()

    async def crawl_page(self, client: httpx.AsyncClient, url: str, depth: int) -> List[str]:
        # Quick check with lock
        async with self.lock:
            if url in self.visited or len(self.visited) >= self.max_pages:
                return []
            self.visited.add(url)
            
        # Perform fetch
        start_time = time.time()
        found_links: List[str] = []
        
        try:
            response = await client.get(url, timeout=10.0)
            elapsed = round(time.time() - start_time, 3)
            
            content_type = response.headers.get("content-type", "")
            if "text/html" not in content_type:
                async with self.lock:
                    self.results.append({
                        "url": url,
                        "status_code": response.status_code,
                        "title": "[Non-HTML Content]",
                        "response_time": elapsed,
                        "depth": depth,
                        "links_count": 0,
                        "images_count": 0,
                        "success": False
                    })
                return []

            html = response.text
            soup = BeautifulSoup(html, "lxml")
            
            # Title
            title = ""
            if soup.title and soup.title.string:
                title = clean_text(soup.title.string)
            else:
                title = f"[No Title] {urlparse(url).path}"
                
            # Links
            a_tags = soup.find_all("a", href=True)
            img_tags = soup.find_all("img")
            
            for a in a_tags:
                href = a["href"].strip()
                if not href or href.startswith(("#", "javascript:", "mailto:", "tel:")):
                    continue
                full_href = urljoin(str(response.url), href)
                # Parse to check domain
                if is_internal_url(full_href, self.base_domain):
                    # Clean fragment
                    clean_href = full_href.split("#")[0]
                    found_links.append(clean_href)
                    
            async with self.lock:
                self.results.append({
                    "url": str(response.url),
                    "status_code": response.status_code,
                    "title": title,
                    "response_time": elapsed,
                    "depth": depth,
                    "links_count": len(a_tags),
                    "images_count": len(img_tags),
                    "success": response.status_code == 200
                })
                
        except Exception as e:
            elapsed = round(time.time() - start_time, 3)
            async with self.lock:
                self.results.append({
                    "url": url,
                    "status_code": 0,
                    "title": f"[Error: {type(e).__name__}]",
                    "response_time": elapsed,
                    "depth": depth,
                    "links_count": 0,
                    "images_count": 0,
                    "success": False,
                    "error_message": str(e)
                })
                
        return found_links

    async def start(self) -> List[Dict[str, Any]]:
        async with httpx.AsyncClient(headers=DEFAULT_HEADERS, follow_redirects=True, timeout=12.0) as client:
            # We crawl layer by layer (BFS) to manage depth correctly
            current_layer = [self.start_url]
            
            for depth in range(1, self.max_depth + 1):
                if not current_layer or len(self.visited) >= self.max_pages:
                    break
                    
                # De-duplicate current layer and filter out visited URLs
                unique_urls = []
                for u in current_layer:
                    if u not in self.visited and u not in unique_urls:
                        unique_urls.append(u)
                        
                # Slice layer to not exceed max_pages limits
                remaining_slots = self.max_pages - len(self.visited)
                if remaining_slots <= 0:
                    break
                unique_urls = unique_urls[:remaining_slots]
                
                # Fetch current layer concurrently
                tasks = [self.crawl_page(client, url, depth) for url in unique_urls]
                next_layer_lists = await asyncio.gather(*tasks)
                
                # Flatten the list of links for the next layer
                next_layer = []
                for lst in next_layer_lists:
                    for link in lst:
                        next_layer.append(link)
                
                current_layer = next_layer
                
        return self.results
