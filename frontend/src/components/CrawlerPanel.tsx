import React, { useState } from "react";
import { 
  Play, Download, ShieldAlert, 
  ExternalLink, Clock, Link as LinkIcon, RefreshCw
} from "lucide-react";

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

interface CrawlerPanelProps {
  onStartCrawl: (url: string, maxPages: number, maxDepth: number) => Promise<void>;
  isCrawling: boolean;
  crawlResult: CrawlerResponse | null;
  crawlError: string | null;
  onExtractCompany?: (url: string) => void;
}

export const CrawlerPanel: React.FC<CrawlerPanelProps> = ({
  onStartCrawl,
  isCrawling,
  crawlResult,
  crawlError,
  onExtractCompany,
}) => {
  const [url, setUrl] = useState<string>("");
  const [maxPages, setMaxPages] = useState<number>(15);
  const [maxDepth, setMaxDepth] = useState<number>(2);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    onStartCrawl(url, maxPages, maxDepth);
  };

  const downloadJSON = (data: any, filename: string) => {
    const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
      JSON.stringify(data, null, 2)
    )}`;
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", jsonString);
    downloadAnchor.setAttribute("download", filename);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const downloadCSV = (headers: string[], rows: string[][], filename: string) => {
    const csvContent = "data:text/csv;charset=utf-8," 
      + [headers.join(","), ...rows.map(e => e.map(val => `"${val.replace(/"/g, '""')}"`).join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", encodedUri);
    downloadAnchor.setAttribute("download", filename);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
      
      {/* Search / Config panel */}
      <div className="glass-card" style={{ padding: "2rem" }}>
        <h3 style={{ fontSize: "1.4rem", marginBottom: "0.5rem" }}>Multi-Page Domain Crawler</h3>
        <p style={{ color: "var(--text-secondary)", fontSize: "0.95rem", marginBottom: "1.5rem" }}>
          Scan multiple pages within the same website domain recursively. The crawler discovers and indexes URLs dynamically.
        </p>

        <form onSubmit={handleSubmit}>
          <div className="crawler-settings">
            <div>
              <label className="field-label">Seed URL</label>
              <input 
                type="text" 
                placeholder="e.g. scrape-me.org, example.com" 
                className="text-input"
                style={{ width: "100%" }}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={isCrawling}
              />
            </div>
            <div>
              <label className="field-label">Max Pages</label>
              <input 
                type="number" 
                min="1" 
                max="50" 
                className="text-input" 
                style={{ width: "100%" }}
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value))}
                disabled={isCrawling}
              />
            </div>
            <div>
              <label className="field-label">Max Depth</label>
              <input 
                type="number" 
                min="1" 
                max="4" 
                className="text-input" 
                style={{ width: "100%" }}
                value={maxDepth}
                onChange={(e) => setMaxDepth(Number(e.target.value))}
                disabled={isCrawling}
              />
            </div>
          </div>
          
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button 
              type="submit" 
              className="btn btn-primary"
              disabled={isCrawling || !url.trim()}
            >
              {isCrawling ? (
                <>
                  <RefreshCw size={18} className="spinner" /> Crawling Site...
                </>
              ) : (
                <>
                  <Play size={18} /> Run Domain Crawl
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Crawl Loader */}
      {isCrawling && (
        <div className="glass-card" style={{ padding: "3rem", textAlign: "center" }}>
          <RefreshCw size={48} className="spinner" color="var(--accent-purple)" style={{ marginBottom: "1.5rem" }} />
          <h3 className="loading-pulse" style={{ fontSize: "1.3rem", marginBottom: "0.5rem" }}>Traversing links recursively...</h3>
          <p style={{ color: "var(--text-secondary)" }}>
            Building site map, crawling internal pages, and collecting tags. Please wait, this could take up to 20-30 seconds.
          </p>
        </div>
      )}

      {/* Crawl Error */}
      {crawlError && !isCrawling && (
        <div className="glass-card" style={{ padding: "2rem", border: "1px solid var(--danger)", display: "flex", gap: "1rem", alignItems: "center" }}>
          <ShieldAlert size={36} color="var(--danger)" />
          <div>
            <h4 style={{ color: "var(--text-primary)", fontSize: "1.1rem", marginBottom: "0.25rem" }}>Crawl Interrupted</h4>
            <p style={{ color: "var(--text-secondary)" }}>{crawlError}</p>
          </div>
        </div>
      )}

      {/* Crawl Result Display */}
      {crawlResult && !isCrawling && (
        <div className="glass-card" style={{ padding: "2rem" }}>
          <div 
            style={{ 
              display: "flex", 
              justifyContent: "space-between", 
              alignItems: "center", 
              marginBottom: "1.5rem",
              flexWrap: "wrap",
              gap: "1rem" 
            }}
          >
            <div>
              <h3 style={{ fontSize: "1.3rem", marginBottom: "0.25rem" }}>Crawl Index Summary</h3>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                Indexed <strong>{crawlResult.pages_crawled_count}</strong> pages from domain: <code>{crawlResult.base_url}</code>
              </p>
            </div>
            
            <div style={{ display: "flex", gap: "0.75rem" }}>
              <button 
                className="btn btn-secondary"
                onClick={() => downloadCSV(
                  ["URL", "Status Code", "Title", "Response Time (s)", "Depth", "Links Count", "Images Count", "Success"],
                  crawlResult.results.map(r => [
                    r.url, 
                    r.status_code.toString(), 
                    r.title, 
                    r.response_time.toString(), 
                    r.depth.toString(), 
                    r.links_count.toString(), 
                    r.images_count.toString(), 
                    r.success ? "Yes" : "No"
                  ]),
                  "crawl_results.csv"
                )}
              >
                <Download size={16} /> Export CSV
              </button>
              <button 
                className="btn btn-secondary"
                onClick={() => downloadJSON(crawlResult, "crawl_results.json")}
              >
                <Download size={16} /> Export JSON
              </button>
            </div>
          </div>

          <div className="table-wrapper">
            <table className="custom-table">
              <thead>
                <tr>
                  <th style={{ width: "8%" }}>Depth</th>
                  <th style={{ width: "10%" }}>Status</th>
                  <th style={{ width: "40%" }}>Page Title & Target URL</th>
                  <th style={{ width: "14%" }}>Response Time</th>
                  <th style={{ width: "14%" }}>Links / Images</th>
                  <th style={{ width: "14%" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {crawlResult.results.map((page, idx) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: 600, textAlign: "center" }}>{page.depth}</td>
                    <td>
                      <span className={`badge ${page.status_code === 200 ? "badge-success" : "badge-danger"}`}>
                        HTTP {page.status_code || "ERR"}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                        <strong style={{ color: "var(--text-primary)" }}>{page.title}</strong>
                        <span style={{ fontSize: "0.8rem", color: "var(--text-muted)", wordBreak: "break-all" }}>{page.url}</span>
                      </div>
                    </td>
                    <td>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}>
                        <Clock size={12} /> {page.response_time}s
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: "0.5rem", fontSize: "0.8rem" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.15rem", color: "var(--text-secondary)" }}>
                          <LinkIcon size={12} /> {page.links_count}
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.15rem", color: "var(--text-secondary)" }}>
                          📸 {page.images_count}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: "0.35rem" }}>
                        <a 
                          href={page.url} 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className="btn btn-secondary"
                          style={{ padding: "0.35rem 0.65rem", fontSize: "0.75rem" }}
                        >
                          Visit <ExternalLink size={12} />
                        </a>
                        {onExtractCompany && page.success && (
                          <button
                            className="btn btn-secondary"
                            style={{ 
                              padding: "0.35rem 0.65rem", 
                              fontSize: "0.75rem", 
                              background: "linear-gradient(135deg, rgba(139, 92, 246, 0.15), rgba(6, 182, 212, 0.15))",
                              border: "1px solid var(--border-hover)",
                              cursor: "pointer"
                            }}
                            onClick={() => onExtractCompany(page.url)}
                          >
                            Extract Info
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
};
