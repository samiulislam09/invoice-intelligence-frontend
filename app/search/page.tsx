"use client";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Problem, Snippet, Status } from "@/components/ui";
import { get, type SearchHit } from "@/lib/api";
import { date, money, plural } from "@/lib/format";

const PAGE = 25;
const EMPTY = { supplier: "", customer: "", currency: "", status: "", kind: "", date_from: "", date_to: "", total_min: "", total_max: "" };
const MODES = [["hybrid", "Best match"], ["keyword", "Exact words"], ["semantic", "Similar meaning"]] as const;
type Result = { total: number; results: SearchHit[]; pages: { document_id: string; filename: string; page_no: number; snippet: string }[] };

export default function Search() {
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<string>("hybrid");
  const [filters, setFilters] = useState(EMPTY);
  const [sent, setSent] = useState(new URLSearchParams({ mode: "hybrid" }));
  const [offset, setOffset] = useState(0);
  const { data, error, isLoading } = useSWR(`/search?${sent}&limit=${PAGE}&offset=${offset}`, get<Result>, { keepPreviousData: true });
  const asked = sent.has("q");

  function submit(nextMode = mode) {
    const params = new URLSearchParams({ mode: nextMode });
    if (q.trim()) params.set("q", q.trim());
    for (const [k, v] of Object.entries(filters)) if (v.trim()) params.set(k, k === "currency" ? v.trim().toUpperCase() : v.trim());
    setOffset(0);
    setSent(params);
  }
  const field = (name: keyof typeof EMPTY, label: string, type = "text") => (
    <label>{label}<input type={type} step={type === "number" ? "any" : undefined} maxLength={name === "currency" ? 3 : undefined} value={filters[name]}
      onChange={(e) => setFilters({ ...filters, [name]: e.target.value })} /></label>
  );
  const select = (name: keyof typeof EMPTY, label: string, options: [string, string][]) => (
    <label>{label}<select value={filters[name]} onChange={(e) => setFilters({ ...filters, [name]: e.target.value })}>
      <option value="">Any</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  );

  return (
    <>
      <h1>Search invoices</h1>
      <form className="search" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="searchline">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" placeholder="Invoice number, supplier, or what was bought" autoFocus />
          <button className="primary">Search</button>
        </div>
        <div className="tabs" role="group" aria-label="How to search">
          {MODES.map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value} onClick={() => { setMode(value); submit(value); }}>{label}</button>)}
        </div>
        <details>
          <summary>Filters</summary>
          <div className="filters">
            {field("supplier", "Supplier")}{field("customer", "Customer")}
            {field("date_from", "From date", "date")}{field("date_to", "To date", "date")}
            {field("total_min", "Total at least", "number")}{field("total_max", "Total at most", "number")}
            {field("currency", "Currency")}
            {select("status", "Status", [["needs_review", "Needs review"], ["valid", "Valid"], ["approved", "Approved"]])}
            {select("kind", "File type", [["pdf", "PDF"], ["image", "Image"], ["xlsx", "XLSX"], ["xls", "XLS"], ["csv", "CSV"]])}
          </div>
          <button>Apply filters</button> <button type="button" onClick={() => setFilters(EMPTY)}>Clear</button>
        </details>
      </form>
      <Problem error={error} />
      {data && !error && (
        <>
          <p className="hint" role="status">{isLoading ? "Searching" : asked ? plural(data.total, "invoice") + " found" : plural(data.total, "invoice") + ", newest first"}</p>
          <ul className="hits">
            {data.results.map((r) => (
              <li key={r.id}>
                <div className="hitmain">
                  <Link href={`/documents/${r.document_id}?invoice=${r.seq}`}>{r.invoice_number ?? "No invoice number"}</Link>
                  <span>{r.supplier_name ?? "Unknown supplier"}{r.customer_name && ` to ${r.customer_name}`}</span>
                  {r.snippet && <Snippet text={r.snippet} />}
                  <span className="sub">{r.filename}, {r.page_from === r.page_to ? `page ${r.page_from}` : `pages ${r.page_from} to ${r.page_to}`}</span>
                </div>
                <div className="hitside"><strong>{money(r.total, r.currency)}</strong><span>{date(r.invoice_date)}</span><Status value={r.status} /></div>
              </li>
            ))}
          </ul>
          {data.pages.length > 0 && (
            <><h2>Other pages</h2><ul className="hits">{data.pages.map((p) => (
              <li key={`${p.document_id}${p.page_no}`}><div className="hitmain"><Link href={`/documents/${p.document_id}`}>{p.filename}, page {p.page_no}</Link><Snippet text={p.snippet} /></div></li>
            ))}</ul></>
          )}
          {!data.results.length && !data.pages.length && <p className="empty">{asked ? "Nothing found. Try fewer words, or Similar meaning." : "No invoices match."}</p>}
          {data.total > PAGE && (
            <div className="pager">
              <button disabled={!offset} onClick={() => setOffset(offset - PAGE)}>Previous</button>
              <span>{offset + 1} to {Math.min(offset + PAGE, data.total)} of {data.total}</span>
              <button disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)}>Next</button>
            </div>
          )}
        </>
      )}
    </>
  );
}
