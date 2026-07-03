import React, { useState } from "react";
import { 
  Search, Image as ImageIcon, Link as LinkIcon, FileText, 
  Layout, ExternalLink, Database, AlertTriangle, CheckCircle, 
  Download, Terminal, Clock, HardDrive, Globe, Eye
} from "lucide-react";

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
  error?: string;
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
}

interface DashboardProps {
  result: ScrapeResult;
  onEvaluateSelector: (selector: string) => Promise<void>;
  isEvaluatingSelector: boolean;
  onExtractCompany?: (url: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  result,
  onEvaluateSelector,
  isEvaluatingSelector,
  onExtractCompany,
}) => {
  const [activeTab, setActiveTab] = useState<string>("overview");
  const [linksSearch, setLinksSearch] = useState<string>("");
  const [linksFilter, setLinksFilter] = useState<string>("all");
  const [selectedTableId, setSelectedTableId] = useState<number>(1);
  const [sandboxSelector, setSandboxSelector] = useState<string>("");

  if (!result.success) {
    return (
      <div className="glass-card" style={{ padding: "2.5rem", textAlign: "center", border: "1px solid var(--danger)" }}>
        <AlertTriangle size={48} color="var(--danger)" style={{ marginBottom: "1rem" }} />
        <h3 style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>Scrape Failed</h3>
        <p style={{ color: "var(--text-secondary)", marginBottom: "1.5rem" }}>
          {result.error || "An unknown error occurred while fetching the website."}
        </p>
        <div style={{ display: "flex", justifyContent: "center", gap: "1rem" }}>
          <div className="badge badge-danger">Status: {result.status_code || "Network Error"}</div>
          <div className="badge badge-neutral">Time: {result.response_time}s</div>
        </div>
      </div>
    );
  }

  const details = result.details!;

  // Download data utility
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

  // Filter links
  const filteredLinks = details.links.filter(link => {
    const matchesSearch = link.href.toLowerCase().includes(linksSearch.toLowerCase()) || 
                          link.text.toLowerCase().includes(linksSearch.toLowerCase());
    const matchesFilter = linksFilter === "all" || 
                          (linksFilter === "internal" && link.type === "Internal") ||
                          (linksFilter === "external" && link.type === "External");
    return matchesSearch && matchesFilter;
  });

  const warningImagesCount = details.images.filter(img => img.warning).length;

  return (
    <div>
      {/* Metrics Cards */}
      <div className="stats-container">
        <div className="glass-card stat-card">
          <div className="stat-icon purple">
            <Globe size={24} />
          </div>
          <div>
            <div className="stat-value">{result.status_code}</div>
            <div className="stat-label">HTTP Status Code</div>
          </div>
        </div>
        <div className="glass-card stat-card">
          <div className="stat-icon blue">
            <Clock size={24} />
          </div>
          <div>
            <div className="stat-value">{result.response_time}s</div>
            <div className="stat-label">Response Time</div>
          </div>
        </div>
        <div className="glass-card stat-card">
          <div className="stat-icon cyan">
            <HardDrive size={24} />
          </div>
          <div>
            <div className="stat-value">{result.page_size_kb} KB</div>
            <div className="stat-label">HTML Page Size</div>
          </div>
        </div>
        <div className="glass-card stat-card">
          <div className="stat-icon success">
            <CheckCircle size={24} />
          </div>
          <div>
            <div className="stat-value">{details.links.length}</div>
            <div className="stat-label">Total Links Found</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tab-container">
        <button 
          className={`tab-btn ${activeTab === "overview" ? "active" : ""}`}
          onClick={() => setActiveTab("overview")}
        >
          <Layout size={18} /> Overview
        </button>
        <button 
          className={`tab-btn ${activeTab === "metadata" ? "active" : ""}`}
          onClick={() => setActiveTab("metadata")}
        >
          <FileText size={18} /> Meta Tags ({details.meta_tags.length})
        </button>
        <button 
          className={`tab-btn ${activeTab === "structure" ? "active" : ""}`}
          onClick={() => setActiveTab("structure")}
        >
          <Terminal size={18} /> Structure ({details.headings.length})
        </button>
        <button 
          className={`tab-btn ${activeTab === "links" ? "active" : ""}`}
          onClick={() => setActiveTab("links")}
        >
          <LinkIcon size={18} /> Links ({details.links.length})
        </button>
        <button 
          className={`tab-btn ${activeTab === "images" ? "active" : ""}`}
          onClick={() => setActiveTab("images")}
        >
          <ImageIcon size={18} /> Images ({details.images.length})
        </button>
        <button 
          className={`tab-btn ${activeTab === "tables" ? "active" : ""}`}
          onClick={() => setActiveTab("tables")}
        >
          <Database size={18} /> Tables ({details.tables.length})
        </button>
        <button 
          className={`tab-btn ${activeTab === "sandbox" ? "active" : ""}`}
          onClick={() => setActiveTab("sandbox")}
        >
          <Terminal size={18} /> CSS Sandbox
        </button>
      </div>

      {/* Tab Panels */}
      <div className="glass-card" style={{ padding: "2rem" }}>
        
        {/* --- OVERVIEW TAB --- */}
        {activeTab === "overview" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
            <div>
              <h3 style={{ fontSize: "1.5rem", marginBottom: "0.75rem", color: "var(--text-primary)" }}>Page Title</h3>
              <p style={{ fontSize: "1.1rem", color: "var(--accent-cyan)", fontWeight: 600 }}>{details.title || "[No title tag found]"}</p>
            </div>
            
            <div>
              <h3 style={{ fontSize: "1.3rem", marginBottom: "0.5rem" }}>Meta Description</h3>
              <p style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>{details.description || "[No meta description found]"}</p>
            </div>

            {details.keywords && (
              <div>
                <h3 style={{ fontSize: "1.3rem", marginBottom: "0.5rem" }}>Keywords</h3>
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  {details.keywords.split(",").map((kw, idx) => (
                    <span key={idx} className="badge badge-neutral">{kw.trim()}</span>
                  ))}
                </div>
              </div>
            )}

            {/* Social Cards Preview (Open Graph) */}
            <div>
              <h3 style={{ fontSize: "1.3rem", marginBottom: "1rem" }}>Social Media Meta Preview</h3>
              <div 
                className="glass-card" 
                style={{ 
                  display: "grid", 
                  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", 
                  gap: "1.5rem",
                  padding: "1.5rem",
                  background: "rgba(255, 255, 255, 0.01)" 
                }}
              >
                {/* Search for OG parameters */}
                {(() => {
                  const ogTitle = details.meta_tags.find(m => m.name === "og:title")?.content || details.title;
                  const ogDesc = details.meta_tags.find(m => m.name === "og:description")?.content || details.description;
                  const ogImage = details.meta_tags.find(m => m.name === "og:image")?.content;
                  const ogSite = details.meta_tags.find(m => m.name === "og:site_name")?.content;
                  
                  return (
                    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                      <div className="badge badge-success" style={{ alignSelf: "flex-start" }}>Open Graph (Facebook/LinkedIn)</div>
                      <div className="glass-card" style={{ overflow: "hidden", borderRadius: "10px" }}>
                        {ogImage && (
                          <div style={{ height: "160px", overflow: "hidden", background: "#000" }}>
                            <img src={ogImage} alt="OG Card" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                          </div>
                        )}
                        <div style={{ padding: "1rem" }}>
                          {ogSite && <span style={{ fontSize: "0.75rem", color: "var(--accent-purple)", fontWeight: 700 }}>{ogSite.toUpperCase()}</span>}
                          <h4 style={{ margin: "0.25rem 0 0.5rem 0", fontSize: "1rem" }}>{ogTitle}</h4>
                          <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                            {ogDesc}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Twitter Card */}
                {(() => {
                  const twTitle = details.meta_tags.find(m => m.name === "twitter:title")?.content || details.title;
                  const twDesc = details.meta_tags.find(m => m.name === "twitter:description")?.content || details.description;
                  const twImage = details.meta_tags.find(m => m.name === "twitter:image")?.content;
                  const twCardType = details.meta_tags.find(m => m.name === "twitter:card")?.content || "summary";
                  
                  return (
                    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                      <div className="badge badge-success" style={{ alignSelf: "flex-start" }}>Twitter Card ({twCardType})</div>
                      <div className="glass-card" style={{ overflow: "hidden", borderRadius: "10px" }}>
                        {twImage && (
                          <div style={{ height: "160px", overflow: "hidden", background: "#000" }}>
                            <img src={twImage} alt="Twitter Card" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                          </div>
                        )}
                        <div style={{ padding: "1rem" }}>
                          <h4 style={{ margin: "0 0 0.5rem 0", fontSize: "1rem" }}>{twTitle}</h4>
                          <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                            {twDesc}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button className="btn btn-primary" onClick={() => downloadJSON(result, `${details.title.replace(/[^a-zA-Z0-9]/g, "_")}_full_scrape.json`)}>
                <Download size={18} /> Export Full JSON
              </button>
            </div>
          </div>
        )}

        {/* --- METADATA TAB --- */}
        {activeTab === "metadata" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h3 style={{ fontSize: "1.3rem" }}>All Detected Meta & HTTP Header Tags</h3>
              <button 
                className="btn btn-secondary" 
                onClick={() => downloadCSV(
                  ["Name/Property", "Content"], 
                  details.meta_tags.map(m => [m.name, m.content]), 
                  "metadata.csv"
                )}
              >
                <Download size={16} /> Export CSV
              </button>
            </div>

            {details.meta_tags.length === 0 ? (
              <p style={{ color: "var(--text-muted)", textAlign: "center", padding: "2rem" }}>No meta tags found on this page.</p>
            ) : (
              <div className="table-wrapper">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th style={{ width: "30%" }}>Name / Property</th>
                      <th>Content Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {details.meta_tags.map((tag, idx) => (
                      <tr key={idx}>
                        <td style={{ color: "var(--accent-cyan)", fontFamily: "monospace", fontWeight: 600 }}>{tag.name}</td>
                        <td style={{ fontFamily: "monospace", fontSize: "0.9rem" }}>{tag.content}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* --- STRUCTURE TAB --- */}
        {activeTab === "structure" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
              <div>
                <h3 style={{ fontSize: "1.3rem", marginBottom: "0.25rem" }}>Heading Hierarchy Outline</h3>
                <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>Representation of the page structural layout using H1-H6 tags.</p>
              </div>
              <button 
                className="btn btn-secondary" 
                onClick={() => downloadCSV(
                  ["Level", "Tag", "Text"], 
                  details.headings.map(h => [h.level.toString(), h.tag, h.text]), 
                  "structure.csv"
                )}
              >
                <Download size={16} /> Export CSV
              </button>
            </div>

            {details.headings.length === 0 ? (
              <p style={{ color: "var(--text-muted)", textAlign: "center", padding: "2rem" }}>No heading tags (H1-H6) found on this page.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                {details.headings.map((heading, idx) => (
                  <div 
                    key={idx} 
                    className={`tree-node ${heading.tag}`} 
                    style={{ "--indent": heading.level - 1 } as React.CSSProperties}
                  >
                    <div className="tree-node-content">
                      <span className="tree-node-tag">{heading.tag}</span>
                      <span>{heading.text}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* --- LINKS TAB --- */}
        {activeTab === "links" && (
          <div>
            <div 
              style={{ 
                display: "flex", 
                justifyContent: "space-between", 
                alignItems: "center", 
                flexWrap: "wrap",
                gap: "1rem", 
                marginBottom: "1.5rem" 
              }}
            >
              <div style={{ display: "flex", gap: "0.75rem", flex: 1, minWidth: "300px" }}>
                <div className="selector-input-wrapper">
                  <span className="selector-prefix"><Search size={16} /></span>
                  <input 
                    type="text" 
                    placeholder="Search links..." 
                    className="text-input selector-input"
                    value={linksSearch}
                    onChange={(e) => setLinksSearch(e.target.value)}
                  />
                </div>
                <select 
                  className="text-input" 
                  style={{ flex: "0 0 140px", cursor: "pointer" }}
                  value={linksFilter}
                  onChange={(e) => setLinksFilter(e.target.value)}
                >
                  <option value="all">All Links</option>
                  <option value="internal">Internal Only</option>
                  <option value="external">External Only</option>
                </select>
              </div>

              <button 
                className="btn btn-secondary" 
                onClick={() => downloadCSV(
                  ["Anchor Text", "URL", "Type"], 
                  filteredLinks.map(l => [l.text, l.href, l.type]), 
                  "links.csv"
                )}
              >
                <Download size={16} /> Export Filtered CSV
              </button>
            </div>

            {filteredLinks.length === 0 ? (
              <p style={{ color: "var(--text-muted)", textAlign: "center", padding: "2rem" }}>No matching links found.</p>
            ) : (
              <div className="table-wrapper">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th style={{ width: "25%" }}>Anchor Text</th>
                      <th style={{ width: "45%" }}>Target URL</th>
                      <th style={{ width: "15%" }}>Type</th>
                      <th style={{ width: "15%" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLinks.map((link, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 500, color: "var(--text-primary)" }}>{link.text}</td>
                        <td>
                          <a 
                            href={link.href} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            style={{ color: "var(--accent-blue)", display: "inline-flex", alignItems: "center", gap: "0.25rem", textDecoration: "none" }}
                          >
                            {link.href} <ExternalLink size={12} />
                          </a>
                        </td>
                        <td>
                          <span className={`badge ${link.type === "Internal" ? "badge-neutral" : "badge-success"}`}>
                            {link.type}
                          </span>
                        </td>
                        <td>
                          {onExtractCompany && (
                            <button
                              className="btn btn-secondary"
                              style={{ 
                                padding: "0.35rem 0.65rem", 
                                fontSize: "0.75rem", 
                                background: "linear-gradient(135deg, rgba(139, 92, 246, 0.15), rgba(6, 182, 212, 0.15))",
                                border: "1px solid var(--border-hover)",
                                cursor: "pointer"
                              }}
                              onClick={() => onExtractCompany(link.href)}
                            >
                              Extract Info
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* --- IMAGES TAB --- */}
        {activeTab === "images" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem", flexWrap: "wrap", gap: "1rem" }}>
              <div>
                <h3 style={{ fontSize: "1.3rem", marginBottom: "0.25rem" }}>Image Audit & Gallery</h3>
                <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                  Found {details.images.length} images. 
                  {warningImagesCount > 0 ? (
                    <span style={{ color: "var(--warning)", marginLeft: "0.5rem" }}>
                      <AlertTriangle size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: "0.25rem" }} />
                      {warningImagesCount} image(s) missing proper accessibility Alt text.
                    </span>
                  ) : (
                    <span style={{ color: "var(--success)", marginLeft: "0.5rem" }}>
                      <CheckCircle size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: "0.25rem" }} /> All images have alt text.
                    </span>
                  )}
                </p>
              </div>
              <button 
                className="btn btn-secondary" 
                onClick={() => downloadCSV(
                  ["Alt Text", "Image URL", "Warning Tag"], 
                  details.images.map(i => [i.alt, i.src, i.warning ? "Missing Alt" : "OK"]), 
                  "images.csv"
                )}
              >
                <Download size={16} /> Export CSV
              </button>
            </div>

            {details.images.length === 0 ? (
              <p style={{ color: "var(--text-muted)", textAlign: "center", padding: "2rem" }}>No images detected on this page.</p>
            ) : (
              <div className="image-grid">
                {details.images.map((img, idx) => (
                  <div key={idx} className="glass-card image-card">
                    {img.warning && (
                      <span 
                        className="badge badge-warning" 
                        style={{ position: "absolute", top: "0.5rem", right: "0.5rem", zIndex: 2 }}
                        title={img.warning_type}
                      >
                        <AlertTriangle size={12} style={{ marginRight: "0.25rem" }} /> Alt Warning
                      </span>
                    )}
                    <div className="image-thumbnail-container">
                      <img 
                        src={img.src} 
                        alt={img.alt} 
                        className="image-thumbnail"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1594322436404-5a0526db4d13?q=80&w=300&auto=format&fit=crop";
                        }} 
                      />
                    </div>
                    <div className="image-details">
                      <div className="image-alt" title={img.alt || "[Missing]"}>
                        <strong>Alt:</strong> {img.alt || <span style={{ color: "var(--danger)" }}>Missing Alt Tag</span>}
                      </div>
                      <div className="image-url" title={img.src}>
                        <a href={img.src} target="_blank" rel="noopener noreferrer" style={{ color: "var(--text-muted)", textDecoration: "none" }}>
                          {img.src}
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* --- TABLES TAB --- */}
        {activeTab === "tables" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem", flexWrap: "wrap", gap: "1rem" }}>
              <div>
                <h3 style={{ fontSize: "1.3rem", marginBottom: "0.25rem" }}>Structured Data Tables</h3>
                {details.tables.length > 0 && (
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.5rem" }}>
                    <span style={{ color: "var(--text-secondary)" }}>Active Table:</span>
                    <select 
                      className="text-input" 
                      style={{ padding: "0.25rem 0.5rem", fontSize: "0.85rem" }}
                      value={selectedTableId}
                      onChange={(e) => setSelectedTableId(Number(e.target.value))}
                    >
                      {details.tables.map((t) => (
                        <option key={t.id} value={t.id}>Table {t.id} ({t.total_cols} cols x {t.total_rows} rows)</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              
              {details.tables.length > 0 && (
                <button 
                  className="btn btn-secondary" 
                  onClick={() => {
                    const currentTable = details.tables.find(t => t.id === selectedTableId);
                    if (currentTable) {
                      downloadCSV(currentTable.headers, currentTable.rows, `table_${selectedTableId}.csv`);
                    }
                  }}
                >
                  <Download size={16} /> Export Selected CSV
                </button>
              )}
            </div>

            {details.tables.length === 0 ? (
              <p style={{ color: "var(--text-muted)", textAlign: "center", padding: "2rem" }}>No HTML tables detected on this page.</p>
            ) : (
              <div>
                {(() => {
                  const currentTable = details.tables.find(t => t.id === selectedTableId);
                  if (!currentTable) return null;
                  
                  return (
                    <div>
                      {currentTable.rows.length === 0 ? (
                        <p style={{ color: "var(--text-muted)", padding: "1.5rem" }}>Table has headers but contains no rows of data.</p>
                      ) : (
                        <div className="table-wrapper">
                          <table className="custom-table">
                            <thead>
                              <tr>
                                {currentTable.headers.map((h, i) => (
                                  <th key={i}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {currentTable.rows.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx}>{cell}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {/* --- CUSTOM SELECTOR SANDBOX TAB --- */}
        {activeTab === "sandbox" && (
          <div>
            <h3 style={{ fontSize: "1.3rem", marginBottom: "0.5rem" }}>CSS Selector Test Environment</h3>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.95rem", marginBottom: "1.5rem" }}>
              Enter a CSS selector (e.g. <code>.product-title</code>, <code>h2 a</code>, or <code>div[class*="price"]</code>) to scrape targets dynamically.
            </p>

            <div className="sandbox-top">
              <div className="selector-input-wrapper">
                <span className="selector-prefix">CSS</span>
                <input 
                  type="text" 
                  placeholder="e.g. h1, .post-title, a.link"
                  className="text-input selector-input"
                  value={sandboxSelector}
                  onChange={(e) => setSandboxSelector(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      onEvaluateSelector(sandboxSelector);
                    }
                  }}
                />
              </div>
              <button 
                className="btn btn-primary" 
                onClick={() => onEvaluateSelector(sandboxSelector)}
                disabled={isEvaluatingSelector || !sandboxSelector.trim()}
              >
                {isEvaluatingSelector ? "Evaluating..." : "Run Selector"}
              </button>
            </div>

            {/* Selector matches */}
            {isEvaluatingSelector && (
              <p style={{ color: "var(--accent-cyan)", textAlign: "center", padding: "2rem" }}>Querying DOM elements from remote cache...</p>
            )}

            {!isEvaluatingSelector && details.selector_matches && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                  <h4 style={{ fontSize: "1.1rem" }}>Matches Found ({details.selector_matches.length})</h4>
                  {details.selector_matches.length > 0 && !details.selector_matches[0].error && (
                    <button 
                      className="btn btn-secondary" 
                      onClick={() => downloadCSV(
                        ["ID", "Tag", "Text", "Attributes"], 
                        details.selector_matches!.map(m => [m.id.toString(), m.tag, m.text, JSON.stringify(m.attributes)]), 
                        "selector_matches.csv"
                      )}
                    >
                      <Download size={16} /> Export Matches CSV
                    </button>
                  )}
                </div>

                {details.selector_matches.length === 0 ? (
                  <p style={{ color: "var(--text-muted)", textAlign: "center", padding: "2rem" }}>No elements match this selector.</p>
                ) : details.selector_matches[0].error ? (
                  <div className="badge badge-danger" style={{ display: "block", padding: "1rem", whiteSpace: "normal" }}>
                    {details.selector_matches[0].error}
                  </div>
                ) : (
                  <div className="table-wrapper">
                    <table className="custom-table">
                      <thead>
                        <tr>
                          <th style={{ width: "8%" }}>ID</th>
                          <th style={{ width: "12%" }}>Tag</th>
                          <th style={{ width: "40%" }}>Text Content</th>
                          <th style={{ width: "40%" }}>HTML Markup / Attributes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {details.selector_matches.map((match) => (
                          <tr key={match.id}>
                            <td style={{ fontWeight: 600 }}>{match.id}</td>
                            <td><span className="badge badge-neutral" style={{ textTransform: "uppercase" }}>{match.tag}</span></td>
                            <td style={{ color: "var(--text-primary)" }}>{match.text || <span style={{ color: "var(--text-muted)" }}>[Empty Text]</span>}</td>
                            <td>
                              <details style={{ cursor: "pointer" }}>
                                <summary style={{ color: "var(--accent-cyan)", outline: "none", fontSize: "0.85rem" }}>
                                  <Eye size={12} style={{ marginRight: "0.25rem", verticalAlign: "middle" }} /> View Attributes & HTML
                                </summary>
                                <div style={{ marginTop: "0.5rem", padding: "0.5rem", background: "rgba(0,0,0,0.3)", borderRadius: "6px" }}>
                                  <div style={{ marginBottom: "0.5rem" }}>
                                    <strong style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Attributes:</strong>
                                    <pre style={{ fontSize: "0.75rem", margin: 0, overflowX: "auto" }}>{JSON.stringify(match.attributes, null, 2)}</pre>
                                  </div>
                                  <div>
                                    <strong style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>HTML Snippet:</strong>
                                    <pre style={{ fontSize: "0.75rem", margin: 0, whiteSpace: "pre-wrap", overflowX: "auto", color: "var(--accent-purple)" }}>
                                      {match.html}
                                    </pre>
                                  </div>
                                </div>
                              </details>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
};
