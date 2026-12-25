"use client";
import { SearchIcon, SearchX, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Choice, FileIcon, Nothing, Pager, Problem, Snippet, Status, Title } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { get, type SearchHit } from "@/lib/api";
import { date, money, plural } from "@/lib/format";

const PAGE = 25;
const EMPTY = { supplier: "", customer: "", currency: "", status: "", kind: "", date_from: "", date_to: "", total_min: "", total_max: "" };
const MODES = [["hybrid", "Best match"], ["keyword", "Exact words"], ["semantic", "Similar meaning"]] as const;
const HIT = "font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset";
type Result = { total: number; capped: boolean; results: SearchHit[]; pages: { document_id: string; filename: string; page_no: number; snippet: string }[] };

export default function Search() {
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<(typeof MODES)[number][0]>("hybrid");
  const [chosen, setFilters] = useState(EMPTY);
  const [sent, setSent] = useState(new URLSearchParams({ mode: "hybrid" }));
  const [offset, setOffset] = useState(0);
  const { data, error, isLoading } = useSWR(`/search?${sent}&limit=${PAGE}&offset=${offset}`, get<Result>, { keepPreviousData: true });
  const asked = sent.has("q");

  function submit(nextMode = mode, filters = chosen) {
    const params = new URLSearchParams({ mode: nextMode });
    if (q.trim()) params.set("q", q.trim());
    for (const [k, v] of Object.entries(filters)) if (v.trim()) params.set(k, k === "currency" ? v.trim().toUpperCase() : v.trim());
    setOffset(0);
    setSent(params);
  }
  const active = Object.values(chosen).filter((v) => v.trim()).length;
  const field = (name: keyof typeof EMPTY, label: string, type = "text") => (
    <div className="flex flex-col gap-1.5"><Label htmlFor={name} className="text-muted-foreground">{label}</Label>
      <Input id={name} className="h-9" type={type} step={type === "number" ? "any" : undefined} maxLength={name === "currency" ? 3 : undefined} value={chosen[name]}
        onChange={(e) => setFilters({ ...chosen, [name]: e.target.value })} /></div>
  );
  const select = (name: keyof typeof EMPTY, label: string, options: [string, string][]) => (
    <div className="flex flex-col gap-1.5"><Label htmlFor={name} className="text-muted-foreground">{label}</Label>
      <NativeSelect id={name} className="w-full [&_select]:h-9" value={chosen[name]} onChange={(e) => setFilters({ ...chosen, [name]: e.target.value })}>
        <NativeSelectOption value="">Any</NativeSelectOption>{options.map(([v, l]) => <NativeSelectOption key={v} value={v}>{l}</NativeSelectOption>)}
      </NativeSelect></div>
  );

  return (
    <>
      <Title lead="Find an invoice by number, by name, or by what was bought.">Search invoices</Title>
      <form className="mb-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="flex max-w-3xl gap-2">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input type="search" className="h-11 bg-card pl-10 text-base md:text-base" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" placeholder="Try INV-2041 or safety gloves" autoFocus />
          </div>
          <Button className="h-11 px-5">Search</Button>
        </div>
        <Collapsible>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Choice label="How to search" value={mode} options={MODES} onChange={(v) => { setMode(v); submit(v); }} />
            <CollapsibleTrigger asChild><Button type="button" variant="outline" size="lg"><SlidersHorizontal />Filters{active > 0 && ` (${active})`}</Button></CollapsibleTrigger>
          </div>
          <CollapsibleContent>
            <Card className="mt-3 px-5 py-5">
              <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
                {field("supplier", "Supplier")}{field("customer", "Customer")}
                {field("date_from", "From date", "date")}{field("date_to", "To date", "date")}
                {field("total_min", "Total at least", "number")}{field("total_max", "Total at most", "number")}
                {field("currency", "Currency")}
                {select("status", "Status", [["needs_review", "Needs review"], ["valid", "Valid"], ["approved", "Approved"]])}
                {select("kind", "File type", [["pdf", "PDF"], ["image", "Image"], ["xlsx", "XLSX"], ["xls", "XLS"], ["csv", "CSV"]])}
              </div>
              <div className="flex gap-2"><Button size="lg">Apply filters</Button><Button type="button" size="lg" variant="ghost" onClick={() => { setFilters(EMPTY); submit(mode, EMPTY); }}>Clear</Button></div>
            </Card>
          </CollapsibleContent>
        </Collapsible>
      </form>
      <Problem error={error} />
      {!data && !error && <Skeleton className="h-96 rounded-xl" />}
      {data && !error && (
        <>
          <p className="mb-2 text-sm text-muted-foreground tabular-nums" role="status">{isLoading ? "Searching" : data.capped ? `Best ${data.total} matches` : asked ? plural(data.total, "invoice") + " found" : plural(data.total, "invoice") + ", newest first"}</p>
          {data.results.length > 0 && (
            <Card className="py-0"><ul className="divide-y">
              {data.results.map((r) => (
                <li key={r.id} className="relative flex items-start gap-4 px-4 py-3.5 transition-colors hover:bg-muted/50">
                  <span className="hidden sm:block"><FileIcon kind={r.kind as "pdf"} /></span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/documents/${r.document_id}?invoice=${r.seq}`} className={HIT}>{r.supplier_name ?? "Unknown supplier"}</Link>
                    <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">{r.invoice_number ?? "No invoice number"}</span>{r.customer_name && ` for ${r.customer_name}`}, {r.filename}, {r.page_from === r.page_to ? `page ${r.page_from}` : `pages ${r.page_from} to ${r.page_to}`}</p>
                    {r.snippet && <Snippet text={r.snippet} />}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 tabular-nums"><strong className="font-semibold">{money(r.total, r.currency)}</strong><span className="text-sm text-muted-foreground">{date(r.invoice_date)}</span><Status value={r.status} /></div>
                </li>
              ))}
            </ul></Card>
          )}
          {data.pages.length > 0 && (
            <><h2 className="mt-8 mb-2 text-lg font-semibold">Other pages</h2><Card className="py-0"><ul className="divide-y">{data.pages.map((p) => (
              <li key={`${p.document_id}${p.page_no}`} className="relative px-4 py-3.5 hover:bg-muted/50"><Link href={`/documents/${p.document_id}?page=${p.page_no}`} className={HIT}>{p.filename}, page {p.page_no}</Link><Snippet text={p.snippet} /></li>
            ))}</ul></Card></>
          )}
          {!data.results.length && !data.pages.length && <Card><Nothing icon={SearchX} title={asked ? "Nothing found" : "No invoices match"}>{asked ? "Try fewer words, or Similar meaning." : "Change or clear the filters."}</Nothing></Card>}
          <Pager offset={offset} size={PAGE} total={data.total} onChange={setOffset} />
        </>
      )}
    </>
  );
}
