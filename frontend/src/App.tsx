import { useState, useEffect } from "react";
import { 
  Globe, Terminal, History, Sparkles, RefreshCw, Trash2, Building
} from "lucide-react";
import { Dashboard } from "./components/Dashboard";
import { CrawlerPanel } from "./components/CrawlerPanel";
import { CompanyPanel } from "./components/CompanyPanel";

const API_BASE = "http://localhost:8000";

interface MetaTag {
  name: string;
  content: string;
}

interface Heading {
  tag: string;
  level: number;
  text: string;
}

interface LinkItem {
  href: string;
  text: string;
  type: "Internal" | "External";
}

interface ImageItem {
  src: string;
  alt: string;
  title: string;
  warning: boolean;
  warning_type: string;
}

interface TableItem {
  id: number;
  headers: string[];
  rows: string[][];
  total_rows: number;
  total_cols: number;
}

interface SelectorMatch {
  id: number;
  tag: string;
  text: string;
  html: string;
  attributes: Record<string, string | string[]>;
}

interface ScrapeDetails {
  title: string;
  description: string;
  keywords: string;
  meta_tags: MetaTag[];
  headings: Heading[];
  links: LinkItem[];
  images: ImageItem[];
  tables: TableItem[];
  selector_matches?: SelectorMatch[];
}

interface ScrapeResult {
  success: boolean;
  url: string;
  base_url: string;
  status_code: number;
  response_time: number;
  page_size_kb: number;
  details?: ScrapeDetails;
  error?: string;
  scraped_at?: string;
}

interface CrawledPage {
  url: string;
  status_code: number;
  title: string;
  response_time: number;
  depth: number;
  links_count: number;
  images_count: number;
  success: boolean;
  error_message?: string;
}

interface CrawlerResponse {
  success: boolean;
  seed_url: string;
  base_url: string;
  pages_crawled_count: number;
  results: CrawledPage[];
}

function App() {
  const [mode, setMode] = useState<"scrape" | "crawl" | "company">("scrape");
  const [url, setUrl] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [scrapeResult, setScrapeResult] = useState<ScrapeResult | null>(null);
  
  // Custom CSS selector state
  const [isEvaluatingSelector, setIsEvaluatingSelector] = useState<boolean>(false);

  // Crawling state
  const [isCrawling, setIsCrawling] = useState<boolean>(false);
  const [crawlResult, setCrawlResult] = useState<CrawlerResponse | null>(null);
  const [crawlError, setCrawlError] = useState<string | null>(null);

  // Company Extractor state
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractResult, setExtractResult] = useState<any | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [companyUrl, setCompanyUrl] = useState<string>("");
  const [isBulkExtracting, setIsBulkExtracting] = useState<boolean>(false);
  const [bulkResult, setBulkResult] = useState<any | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);

  // History state
  const [history, setHistory] = useState<ScrapeResult[]>([]);

  // Load history from localStorage
  useEffect(() => {
    const saved = localStorage.getItem("scrape_history");
    if (saved) {
      try {
        setHistory(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to parse scrape history", e);
      }
    }
  }, []);

  const saveHistory = (newHistory: ScrapeResult[]) => {
    setHistory(newHistory);
    localStorage.setItem("scrape_history", JSON.stringify(newHistory));
  };

  const handleScrape = async (targetUrl: string, selector: string = "") => {
    if (!targetUrl.trim()) return;
    setIsLoading(true);
    setScrapeResult(null);

    try {
      const response = await fetch(`${API_BASE}/api/scrape`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl, custom_selector: selector || null }),
      });

      const data = await response.json();
      
      const enrichedResult: ScrapeResult = {
        ...data,
        scraped_at: new Date().toLocaleTimeString(),
      };

      setScrapeResult(enrichedResult);

      if (enrichedResult.success) {
        // Add to history, remove duplicates of same URL to keep it clean
        const filteredHistory = history.filter(item => item.url !== enrichedResult.url);
        const updatedHistory = [enrichedResult, ...filteredHistory].slice(0, 10); // keep last 10
        saveHistory(updatedHistory);
      }
    } catch (err) {
      setScrapeResult({
        success: false,
        url: targetUrl,
        base_url: "",
        status_code: 0,
        response_time: 0,
        page_size_kb: 0,
        error: "Failed to connect to the backend server. Make sure the FastAPI service is running on port 8000.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleEvaluateSelector = async (selector: string) => {
    if (!scrapeResult || !scrapeResult.success || !selector.trim()) return;
    setIsEvaluatingSelector(true);

    try {
      const response = await fetch(`${API_BASE}/api/scrape`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: scrapeResult.url, custom_selector: selector }),
      });

      const data = await response.json();
      if (data.success) {
        setScrapeResult(prev => {
          if (!prev) return null;
          return {
            ...prev,
            details: {
              ...prev.details!,
              selector_matches: data.details.selector_matches
            }
          };
        });
      }
    } catch (err) {
      console.error("Failed to evaluate selector", err);
    } finally {
      setIsEvaluatingSelector(false);
    }
  };

  const handleStartCrawl = async (targetUrl: string, maxPages: number, maxDepth: number) => {
    setIsCrawling(true);
    setCrawlResult(null);
    setCrawlError(null);

    try {
      const response = await fetch(`${API_BASE}/api/crawl`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl, max_pages: maxPages, max_depth: maxDepth }),
      });

      const data = await response.json();
      if (response.ok) {
        setCrawlResult(data);
      } else {
        setCrawlError(data.detail || "Failed to complete crawler run.");
      }
    } catch (err) {
      setCrawlError("Failed to connect to the backend server. Make sure the FastAPI service is running on port 8000.");
    } finally {
      setIsCrawling(false);
    }
  };

  const handleStartExtract = async (targetUrl: string) => {
    setIsExtracting(true);
    setExtractResult(null);
    setExtractError(null);

    try {
      const response = await fetch(`${API_BASE}/api/company`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl }),
      });

      const data = await response.json();
      if (response.ok && data.success) {
        setExtractResult(data);
        return data;
      } else {
        setExtractError(data.error || data.detail || "Failed to extract company contact details.");
        return null;
      }
    } catch (err) {
      setExtractError("Failed to connect to the backend server. Make sure the FastAPI service is running on port 8000.");
      return null;
    } finally {
      setIsExtracting(false);
    }
  };

  const handleExtractCompanyRedirect = (targetUrl: string) => {
    setCompanyUrl(targetUrl);
    setMode("company");
    
    const lowerUrl = targetUrl.toLowerCase();
    const isBulkTarget = lowerUrl.includes("jobs") || 
                         lowerUrl.includes("career") || 
                         lowerUrl.includes("companies") || 
                         lowerUrl.includes("company-list") ||
                         lowerUrl.includes("directory") ||
                         lowerUrl.includes("member-companies");
                         
    if (isBulkTarget) {
      handleStartBulkExtract(targetUrl, 10);
    } else {
      handleStartExtract(targetUrl);
    }
  };

  const handleStartBulkExtract = async (targetUrl: string, limit: number) => {
    setIsBulkExtracting(true);
    setBulkResult(null);
    setBulkError(null);

    try {
      const response = await fetch(`${API_BASE}/api/company/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl, limit }),
      });

      const data = await response.json();
      if (response.ok && data.success) {
        setBulkResult(data);
        return data;
      } else {
        setBulkError(data.error || data.detail || "Failed to extract bulk company contact details.");
        return null;
      }
    } catch (err) {
      setBulkError("Failed to connect to the backend server. Make sure the FastAPI service is running on port 8000.");
      return null;
    } finally {
      setIsBulkExtracting(false);
    }
  };

  const clearHistory = () => {
    saveHistory([]);
  };

  return (
    <div className="app-container">
      {/* Top Header */}
      <header className="app-header">
        <div className="logo-section">
          <div className="logo-icon">
            <Sparkles size={24} />
          </div>
          <div>
            <h1 className="logo-text">Scrape<span>Master</span> Pro</h1>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem", marginTop: "0.15rem" }}>
              Visual Web Scraper & Domain Crawler
            </p>
          </div>
        </div>

        {/* Global Mode Toggle */}
        <div className="tab-container" style={{ margin: 0, border: "none", padding: 0 }}>
          <button 
            className={`tab-btn ${mode === "scrape" ? "active" : ""}`}
            onClick={() => setMode("scrape")}
          >
            <Globe size={18} /> Scraper Mode
          </button>
          <button 
            className={`tab-btn ${mode === "crawl" ? "active" : ""}`}
            onClick={() => setMode("crawl")}
          >
            <Terminal size={18} /> Crawler Mode
          </button>
          <button 
            className={`tab-btn ${mode === "company" ? "active" : ""}`}
            onClick={() => setMode("company")}
          >
            <Building size={18} /> Company Extractor
          </button>
        </div>
      </header>

      {/* Main Mode Layouts */}
      {mode === "scrape" ? (
        <div className="dashboard-grid">
          
          {/* LEFT COLUMN: Sidebar History */}
          <aside className="glass-card" style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1.5rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ fontSize: "1.1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <History size={16} color="var(--accent-purple)" /> Scrape History
              </h3>
              {history.length > 0 && (
                <button 
                  onClick={clearHistory} 
                  title="Clear history" 
                  style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <p style={{ color: "var(--text-muted)", fontSize: "0.85rem", textAlign: "center", padding: "1rem" }}>
                No recent scrapes. Enter a URL to start.
              </p>
            ) : (
              <div className="history-list">
                {history.map((item, idx) => (
                  <div 
                    key={idx} 
                    className="glass-card history-item"
                    style={{ 
                      borderColor: scrapeResult?.url === item.url ? "var(--accent-purple)" : "var(--border-color)",
                      background: scrapeResult?.url === item.url ? "rgba(139, 92, 246, 0.05)" : "var(--bg-card)"
                    }}
                    onClick={() => {
                      setScrapeResult(item);
                      setUrl(item.url);
                    }}
                  >
                    <span className="history-item-url" title={item.url}>{item.url}</span>
                    <div className="history-item-meta">
                      <span>{item.scraped_at || "Scraped"}</span>
                      <span style={{ color: "var(--success)" }}>{item.details?.links.length} links</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </aside>

          {/* RIGHT COLUMN: Scrape query & results */}
          <main style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
            
            {/* Scrape Input Bar */}
            <div className="glass-card" style={{ padding: "1.5rem" }}>
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  handleScrape(url);
                }}
              >
                <div className="input-group">
                  <input 
                    type="text" 
                    placeholder="Enter website URL to scrape (e.g. scrape-me.org, wikipedia.org)..." 
                    className="text-input"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    disabled={isLoading}
                  />
                  <button 
                    type="submit" 
                    className="btn btn-primary"
                    disabled={isLoading || !url.trim()}
                  >
                    {isLoading ? (
                      <>
                        <RefreshCw size={18} className="spinner" /> Scraping...
                      </>
                    ) : (
                      "Scrape Page"
                    )}
                  </button>
                </div>
              </form>
            </div>

            {/* Scrape Loading Animation */}
            {isLoading && (
              <div className="glass-card" style={{ padding: "3rem", textAlign: "center" }}>
                <RefreshCw size={48} className="spinner" color="var(--accent-purple)" style={{ marginBottom: "1.5rem" }} />
                <h3 className="loading-pulse" style={{ fontSize: "1.3rem", marginBottom: "0.5rem" }}>Sending crawler spiders...</h3>
                <p style={{ color: "var(--text-secondary)" }}>
                  Connecting to URL, downloading raw HTML, compiling document metadata, auditing accessibility alt tags, and indexing content links.
                </p>
              </div>
            )}

            {/* Scrape Result Dashboard */}
            {scrapeResult && !isLoading && (
              <Dashboard 
                result={scrapeResult} 
                onEvaluateSelector={handleEvaluateSelector}
                isEvaluatingSelector={isEvaluatingSelector}
                onExtractCompany={handleExtractCompanyRedirect}
              />
            )}

            {/* Landing Empty State */}
            {!scrapeResult && !isLoading && (
              <div className="glass-card" style={{ padding: "4rem 2rem", textAlign: "center" }}>
                <Globe size={64} color="var(--accent-purple)" style={{ marginBottom: "1.5rem", opacity: 0.8 }} />
                <h2 style={{ fontSize: "1.8rem", marginBottom: "0.75rem" }}>Start Visual Scraping</h2>
                <p style={{ color: "var(--text-secondary)", maxWidth: "580px", margin: "0 auto 2rem auto", lineHeight: 1.6 }}>
                  Enter any public web page URL above. ScrapeMaster Pro will query it instantly, audit layout structure, detect media alt warnings, parse raw tables, and offer code-based element selection.
                </p>
              </div>
            )}

          </main>
        </div>
      ) : mode === "crawl" ? (
        /* Crawler Mode Layout */
        <CrawlerPanel 
          onStartCrawl={handleStartCrawl}
          isCrawling={isCrawling}
          crawlResult={crawlResult}
          crawlError={crawlError}
          onExtractCompany={handleExtractCompanyRedirect}
        />
      ) : (
        /* Company Extractor Mode Layout */
        <CompanyPanel 
          onStartExtract={handleStartExtract}
          isExtracting={isExtracting}
          extractResult={extractResult}
          extractError={extractError}
          onStartBulkExtract={handleStartBulkExtract}
          isBulkExtracting={isBulkExtracting}
          bulkResult={bulkResult}
          bulkError={bulkError}
          initialUrl={companyUrl}
        />
      )}
    </div>
  );
}

export default App;
