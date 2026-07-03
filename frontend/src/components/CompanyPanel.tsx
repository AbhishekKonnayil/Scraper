import React, { useState, useEffect, useRef } from "react";
import {
  Download, ExternalLink, Copy, Check,
  Building, RefreshCw, Layers, Search,
  Mail, Phone, Globe, ChevronDown, ChevronUp,
  AlertCircle, CheckCircle2, Info
} from "lucide-react";

// ── Types ────────────────────────────────────────────────────────────────────

interface CompanySocials {
  linkedin?: string;
  twitter?: string;
  facebook?: string;
  instagram?: string;
  youtube?: string;
  github?: string;
}

interface CompanyDetails {
  success: boolean;
  url: string;
  company_name: string;
  logo: string;
  description: string;
  emails: string[];
  phone_numbers: string[];
  social_links: CompanySocials;
  addresses: string[];
  pages_scraped: string[];
  error?: string;
}

interface SmartResult {
  mode: "single" | "directory";
  success: boolean;
  seed_url: string;
  companies_found: number;
  results: CompanyDetails[];
  error?: string;
}

interface CompanyPanelProps {
  // Legacy props kept for backward compat with App.tsx
  onStartExtract: (url: string) => Promise<CompanyDetails | null>;
  isExtracting: boolean;
  extractResult: CompanyDetails | null;
  extractError: string | null;
  onStartBulkExtract: (url: string, limit: number) => Promise<any | null>;
  isBulkExtracting: boolean;
  bulkResult: any | null;
  bulkError: string | null;
  initialUrl?: string;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const API_BASE = "http://localhost:8000";

function urlHost(u: string) {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; }
}

function socialIcon(key: string, size = 16) {
  const map: Record<string, { color: string; path: string }> = {
    linkedin: { color: "#0a66c2", path: "M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6zM2 9h4v12H2zM4 6a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" },
    twitter:  { color: "#1da1f2", path: "M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z" },
    github:   { color: "#f0f6fc", path: "M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4M9 18c-4.51 2-5-2-7-2" },
    facebook: { color: "#1877f2", path: "M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" },
  };
  const s = map[key];
  if (!s) return <Globe size={size} color="var(--text-muted)" />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={s.path} />
    </svg>
  );
}

// ── Row ───────────────────────────────────────────────────────────────────────

const CompanyRow: React.FC<{ company: CompanyDetails; idx: number }> = ({ company, idx }) => {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const copy = (t: string) => {
    navigator.clipboard.writeText(t);
    setCopied(t);
    setTimeout(() => setCopied(null), 1800);
  };

  const socials = Object.entries(company.social_links || {}).filter(([, v]) => v);

  return (
    <>
      <tr
        onClick={() => setExpanded(e => !e)}
        style={{
          cursor: "pointer",
          background: expanded ? "rgba(99,102,241,0.08)" : idx % 2 === 0 ? "rgba(255,255,255,0.01)" : "transparent",
          transition: "background 0.15s"
        }}
      >
        {/* Company */}
        <td style={{ padding: "0.85rem 1rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
            <div style={{
              width: 36, height: 36, borderRadius: 6, flexShrink: 0,
              background: "rgba(255,255,255,0.05)", border: "1px solid var(--border-color)",
              display: "grid", placeItems: "center", overflow: "hidden"
            }}>
              {company.logo
                ? <img src={company.logo} alt="" style={{ width: "80%", height: "80%", objectFit: "contain" }} />
                : <Building size={16} color="var(--accent-cyan)" />}
            </div>
            <div>
              <div style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "0.9rem" }}>
                {company.company_name || "Unknown Company"}
              </div>
              <a href={company.url} target="_blank" rel="noopener noreferrer"
                onClick={e => e.stopPropagation()}
                style={{ fontSize: "0.72rem", color: "var(--accent-blue)", textDecoration: "none" }}>
                {urlHost(company.url)} <ExternalLink size={9} style={{ display: "inline" }} />
              </a>
            </div>
          </div>
        </td>

        {/* Emails */}
        <td style={{ padding: "0.85rem 1rem", fontFamily: "monospace", fontSize: "0.8rem" }}>
          {company.emails.length === 0
            ? <span style={{ color: "var(--text-muted)" }}>—</span>
            : <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {company.emails.slice(0, 2).map((e, i) => (
                  <span key={i} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <Mail size={11} color="var(--accent-cyan)" />
                    <span style={{ color: "var(--text-primary)" }}>{e}</span>
                  </span>
                ))}
                {company.emails.length > 2 && (
                  <span style={{ color: "var(--accent-purple)", fontSize: "0.7rem" }}>
                    +{company.emails.length - 2} more
                  </span>
                )}
              </div>
          }
        </td>

        {/* Phone */}
        <td style={{ padding: "0.85rem 1rem", fontFamily: "monospace", fontSize: "0.8rem" }}>
          {company.phone_numbers.length === 0
            ? <span style={{ color: "var(--text-muted)" }}>—</span>
            : <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <Phone size={11} color="var(--accent-green, #4ade80)" />
                {company.phone_numbers[0]}
              </span>
          }
        </td>

        {/* Socials */}
        <td style={{ padding: "0.85rem 1rem" }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {socials.length === 0
              ? <span style={{ color: "var(--text-muted)", fontSize: "0.78rem" }}>—</span>
              : socials.map(([k, v]) => (
                  <a key={k} href={v} target="_blank" rel="noopener noreferrer"
                    onClick={e => e.stopPropagation()}
                    title={k} style={{ display: "inline-flex" }}>
                    {socialIcon(k, 15)}
                  </a>
                ))
            }
          </div>
        </td>

        {/* Expand */}
        <td style={{ padding: "0.85rem 1rem", textAlign: "center" }}>
          {expanded ? <ChevronUp size={15} color="var(--text-muted)" /> : <ChevronDown size={15} color="var(--text-muted)" />}
        </td>
      </tr>

      {/* Expanded detail row */}
      {expanded && (
        <tr style={{ background: "rgba(99,102,241,0.06)" }}>
          <td colSpan={5} style={{ padding: "1rem 1.4rem 1.4rem" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1.2rem" }}>

              {/* Description */}
              <div>
                <div style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "0.4rem" }}>
                  Description
                </div>
                <p style={{ fontSize: "0.83rem", color: "var(--text-secondary)", lineHeight: 1.55, margin: 0 }}>
                  {company.description || "No description available."}
                </p>
              </div>

              {/* All Emails */}
              <div>
                <div style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "0.4rem" }}>
                  All Emails
                </div>
                {company.emails.length === 0
                  ? <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>None found</span>
                  : <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {company.emails.map((e, i) => (
                        <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <code style={{ fontSize: "0.8rem", color: "var(--accent-cyan)" }}>{e}</code>
                          <button onClick={() => copy(e)} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, color: "var(--text-muted)" }}>
                            {copied === e ? <Check size={12} color="var(--accent-cyan)" /> : <Copy size={12} />}
                          </button>
                        </div>
                      ))}
                    </div>
                }
              </div>

              {/* Phones + Pages */}
              <div>
                <div style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "0.4rem" }}>
                  Phone Numbers
                </div>
                {company.phone_numbers.length === 0
                  ? <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>None found</span>
                  : <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {company.phone_numbers.map((p, i) => (
                        <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <code style={{ fontSize: "0.8rem", color: "var(--accent-green, #4ade80)" }}>{p}</code>
                          <button onClick={() => copy(p)} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, color: "var(--text-muted)" }}>
                            {copied === p ? <Check size={12} color="var(--accent-cyan)" /> : <Copy size={12} />}
                          </button>
                        </div>
                      ))}
                    </div>
                }
                {company.addresses.length > 0 && (
                  <>
                    <div style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "0.4rem", marginTop: "0.8rem" }}>
                      Addresses
                    </div>
                    {company.addresses.map((a, i) => (
                      <div key={i} style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{a}</div>
                    ))}
                  </>
                )}
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
};

// ── Main Panel ────────────────────────────────────────────────────────────────

export const CompanyPanel: React.FC<CompanyPanelProps> = ({
  initialUrl = "",
}) => {
  const [inputUrl, setInputUrl] = useState(initialUrl);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SmartResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialUrl) setInputUrl(initialUrl);
  }, [initialUrl]);

  const downloadCSV = (headers: string[], rows: string[][], filename: string) => {
    const csv = [headers, ...rows]
      .map(r => r.map(v => `"${(v || "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const a = document.createElement("a");
    a.href = "data:text/csv;charset=utf-8," + encodeURIComponent(csv);
    a.download = filename;
    a.click();
  };

  const downloadJSON = (data: any, filename: string) => {
    const a = document.createElement("a");
    a.href = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data, null, 2));
    a.download = filename;
    a.click();
  };

  const exportCSV = () => {
    if (!result?.results?.length) return;
    const headers = ["Company Name", "Website", "Description", "Emails", "Phone Numbers", "LinkedIn", "Twitter", "GitHub", "Facebook", "Addresses"];
    const rows = result.results.map(c => [
      c.company_name, c.url, c.description,
      c.emails.join("; "), c.phone_numbers.join("; "),
      c.social_links?.linkedin || "", c.social_links?.twitter || "",
      c.social_links?.github || "", c.social_links?.facebook || "",
      c.addresses.join("; ")
    ]);
    downloadCSV(headers, rows, "company_contacts.csv");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = inputUrl.trim();
    if (!url) return;

    setLoading(true);
    setResult(null);
    setError(null);
    setStatusMsg("🔍 Analysing URL...");

    try {
      setStatusMsg("🌐 Fetching page content...");
      const resp = await fetch(`${API_BASE}/api/company/smart`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, limit }),
      });

      const data: SmartResult = await resp.json();

      if (!resp.ok) {
        setError((data as any).detail || "Request failed.");
        return;
      }

      if (!data.success) {
        setError(data.error || "Extraction failed.");
        return;
      }

      if (data.mode === "directory") {
        setStatusMsg(`✅ Found ${data.companies_found} companies — extracting details...`);
      } else {
        setStatusMsg("✅ Single company page detected — extracting contact details...");
      }

      setResult(data);
    } catch (err: any) {
      setError("Could not reach the backend. Make sure the FastAPI server is running on port 8000.");
    } finally {
      setLoading(false);
      setStatusMsg("");
    }
  };

  const isDirectory = result?.mode === "directory";
  const companies = result?.results || [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.8rem" }}>

      {/* ── Search Card ── */}
      <div className="glass-card" style={{ padding: "2rem" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: "1rem", marginBottom: "1.5rem" }}>
          <div style={{
            width: 48, height: 48, borderRadius: 12, flexShrink: 0,
            background: "linear-gradient(135deg,#6366f1,#8b5cf6)",
            display: "grid", placeItems: "center"
          }}>
            <Building size={22} color="#fff" />
          </div>
          <div>
            <h2 style={{ fontSize: "1.35rem", fontWeight: 700, margin: 0 }}>Company Contact Extractor</h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.88rem", margin: "0.3rem 0 0" }}>
              Paste any link — a company website, career portal, or job directory. The scraper automatically
              detects what type of page it is and extracts all company details.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ display: "flex", gap: "0.75rem", alignItems: "stretch" }}>
            <div style={{ position: "relative", flex: 1 }}>
              <Search size={16} style={{
                position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)",
                color: "var(--text-muted)", pointerEvents: "none"
              }} />
              <input
                ref={inputRef}
                type="text"
                className="text-input"
                placeholder="https://infopark.in/companies  or  https://stripe.com"
                value={inputUrl}
                onChange={e => setInputUrl(e.target.value)}
                disabled={loading}
                style={{ paddingLeft: "2.5rem", width: "100%", boxSizing: "border-box" }}
              />
            </div>

            {/* Limit picker */}
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", minWidth: 130 }}>
              <label style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginBottom: 3 }}>
                Max companies
              </label>
              <input
                type="number"
                className="text-input"
                min={1} max={30}
                value={limit}
                onChange={e => setLimit(Number(e.target.value))}
                disabled={loading}
                style={{ width: "100%", textAlign: "center" }}
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading || !inputUrl.trim()}
              style={{ alignSelf: "flex-end", paddingInline: "1.6rem", height: 44, whiteSpace: "nowrap" }}>
              {loading
                ? <><RefreshCw size={16} className="spinner" /> Extracting…</>
                : <><Layers size={16} /> Extract Details</>
              }
            </button>
          </div>

          {/* Info chips */}
          <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.85rem", flexWrap: "wrap" }}>
            {[
              { icon: <Building size={11} />, label: "Single company website" },
              { icon: <Layers size={11} />, label: "Career portals (Infopark, Technopark, …)" },
              { icon: <Globe size={11} />, label: "Job boards & directories" },
            ].map(({ icon, label }) => (
              <span key={label} style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                padding: "0.25rem 0.65rem", borderRadius: 99,
                background: "rgba(255,255,255,0.04)", border: "1px solid var(--border-color)",
                fontSize: "0.72rem", color: "var(--text-muted)"
              }}>
                {icon} {label}
              </span>
            ))}
          </div>
        </form>

        {/* Status / loading message */}
        {loading && statusMsg && (
          <div style={{
            display: "flex", alignItems: "center", gap: "0.6rem",
            marginTop: "1rem", padding: "0.75rem 1rem",
            borderRadius: 8, background: "rgba(99,102,241,0.1)",
            border: "1px solid rgba(99,102,241,0.3)", fontSize: "0.88rem", color: "var(--text-secondary)"
          }}>
            <RefreshCw size={14} className="spinner" color="var(--accent-purple)" />
            {statusMsg}
          </div>
        )}

        {/* Error */}
        {error && !loading && (
          <div style={{
            display: "flex", alignItems: "flex-start", gap: "0.6rem",
            marginTop: "1rem", padding: "0.85rem 1rem",
            borderRadius: 8, background: "rgba(239,68,68,0.08)",
            border: "1px solid rgba(239,68,68,0.3)", fontSize: "0.85rem", color: "#fca5a5"
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* ── Result Section ── */}
      {result && !loading && companies.length > 0 && (
        <div className="glass-card" style={{ padding: "1.5rem" }}>

          {/* Header */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem", marginBottom: "1.2rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
              <CheckCircle2 size={18} color="#4ade80" />
              <div>
                <span style={{ fontWeight: 700, fontSize: "1.05rem" }}>
                  {isDirectory ? `${companies.length} Companies Extracted` : "Company Details"}
                </span>
                <span style={{ marginLeft: "0.5rem", fontSize: "0.78rem", color: "var(--text-muted)" }}>
                  from <code style={{ fontSize: "0.78rem" }}>{urlHost(result.seed_url)}</code>
                </span>
              </div>
              <span style={{
                padding: "0.2rem 0.6rem", borderRadius: 99, fontSize: "0.7rem", fontWeight: 600,
                background: isDirectory ? "rgba(99,102,241,0.2)" : "rgba(34,197,94,0.15)",
                color: isDirectory ? "var(--accent-purple)" : "#4ade80",
                border: `1px solid ${isDirectory ? "rgba(99,102,241,0.4)" : "rgba(34,197,94,0.3)"}`
              }}>
                {isDirectory ? "Directory" : "Single"}
              </span>
            </div>

            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button className="btn btn-primary" onClick={exportCSV} style={{ fontSize: "0.82rem" }}>
                <Download size={14} /> Export CSV
              </button>
              <button className="btn btn-secondary" onClick={() => downloadJSON(result, "company_contacts.json")} style={{ fontSize: "0.82rem" }}>
                <Download size={14} /> JSON
              </button>
            </div>
          </div>

          {isDirectory && (
            <div style={{
              display: "flex", alignItems: "center", gap: "0.5rem",
              padding: "0.5rem 0.85rem", borderRadius: 6,
              background: "rgba(99,102,241,0.07)", border: "1px solid rgba(99,102,241,0.2)",
              fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "1rem"
            }}>
              <Info size={13} />
              Click any row to expand full details (emails, phone numbers, description).
            </div>
          )}

          {/* Table */}
          <div className="table-wrapper" style={{ overflowX: "auto" }}>
            <table className="custom-table" style={{ fontSize: "0.88rem", width: "100%" }}>
              <thead>
                <tr>
                  <th style={{ width: "28%" }}>Company</th>
                  <th style={{ width: "26%" }}>Emails</th>
                  <th style={{ width: "18%" }}>Phone</th>
                  <th style={{ width: "16%" }}>Socials</th>
                  <th style={{ width: "12%", textAlign: "center" }}></th>
                </tr>
              </thead>
              <tbody>
                {companies.map((c, i) => (
                  <CompanyRow key={i} company={c} idx={i} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Empty state ── */}
      {!result && !loading && !error && (
        <div className="glass-card" style={{ padding: "4rem 2rem", textAlign: "center" }}>
          <Building size={60} color="var(--accent-purple)" style={{ opacity: 0.6, marginBottom: "1.2rem" }} />
          <h3 style={{ fontSize: "1.5rem", marginBottom: "0.6rem" }}>Smart Company Extractor</h3>
          <p style={{ color: "var(--text-secondary)", maxWidth: 540, margin: "0 auto", lineHeight: 1.65, fontSize: "0.92rem" }}>
            Paste a <strong>company website</strong> to get emails, phone numbers, and social links.<br />
            Or paste a <strong>career portal / job directory</strong> (like Infopark, Technopark, HN Jobs) and
            the scraper will automatically find every company card, navigate into each one,
            and build a full contact list — exported as CSV in one click.
          </p>
          <div style={{ display: "flex", gap: "1rem", justifyContent: "center", marginTop: "2rem", flexWrap: "wrap" }}>
            {[
              { label: "infopark.in/companies", icon: <Layers size={13} /> },
              { label: "technopark.org/companies", icon: <Layers size={13} /> },
              { label: "stripe.com", icon: <Building size={13} /> },
            ].map(({ label, icon }) => (
              <button key={label} className="btn btn-secondary"
                onClick={() => { setInputUrl(`https://${label}`); inputRef.current?.focus(); }}
                style={{ fontSize: "0.78rem", gap: 5 }}>
                {icon} {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── No results state ── */}
      {result && !loading && companies.length === 0 && (
        <div className="glass-card" style={{ padding: "3rem 2rem", textAlign: "center" }}>
          <AlertCircle size={48} color="var(--text-muted)" style={{ opacity: 0.5, marginBottom: "1rem" }} />
          <p style={{ color: "var(--text-secondary)" }}>
            No company details could be extracted. The page may require JavaScript rendering or be rate-limited.
          </p>
        </div>
      )}
    </div>
  );
};
