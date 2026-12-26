"use client";
import { CloudUpload, FileSearch, Inbox, Search } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import useSWR from "swr";
import { Choice, FileIcon, Nothing, Notice, Pager, Problem, Status, Title } from "@/components/common";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { get, upload, type Doc, type DocStatus, type UploadResult } from "@/lib/api";
import { plural, seconds, size, time } from "@/lib/format";
import { cn } from "@/lib/utils";

const PAGE = 25;
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.tif,.tiff,.xlsx,.xls,.csv";
const FILTERS: [DocStatus | "", string][] = [
  ["", "All"], ["needs_review", "Needs review"], ["processing", "Processing"], ["completed", "Done"], ["failed", "Failed"],
];
const WIDE = "hidden md:table-cell";
type Stats = { documents: Partial<Record<DocStatus, number>>; llm_enabled: boolean };

export default function Documents() {
  const [status, setStatus] = useState<DocStatus | "">("");
  const [name, setName] = useState("");
  const [offset, setOffset] = useState(0);
  const query = new URLSearchParams({ limit: String(PAGE), offset: String(offset), q: name });
  if (status) query.append("status", status);
  if (status === "processing") query.append("status", "queued"); // waiting is part of processing
  const working = (docs?: Doc[]) => docs?.some((d) => d.status === "queued" || d.status === "processing" || d.llm_status === "pending");
  const list = useSWR(`/documents?${query}`, get<{ total: number; documents: Doc[] }>, {
    refreshInterval: (data) => (working(data?.documents) ? 1000 : 10000),
    keepPreviousData: true,
  });
  const stats = useSWR("/stats", get<Stats>, { refreshInterval: working(list.data?.documents) ? 1000 : 10000 });
  const refresh = () => { list.mutate(); stats.mutate(); };
  const counts = stats.data?.documents ?? {};
  const count = (s: DocStatus) => (counts[s] ?? 0) + (s === "processing" ? counts.queued ?? 0 : 0);
  const total = list.data?.total ?? 0;
  const all = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <>
      <Title lead="Upload invoices and receipts. Values are read, checked, and flagged when something doesn't add up.">Documents</Title>
      <Uploader onDone={refresh} />
      {stats.data && !stats.data.llm_enabled && (
        <Notice>AI is off because no Gemini or Groq key is set. Clear documents are still read in full; unclear values are flagged for review.</Notice>
      )}
      <div className="mt-8 mb-3 flex flex-wrap items-center justify-between gap-3">
        <Choice label="Filter by status" value={status} onChange={(v) => { setStatus(v); setOffset(0); }}
          options={FILTERS.map(([value, label]) => [value, label, value ? count(value) : all] as const)} />
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" placeholder="Find by file name" aria-label="Find by file name" className="h-9 bg-card pl-8" value={name}
            onChange={(e) => { setName(e.target.value); setOffset(0); }} />
        </div>
      </div>
      <Problem error={list.error} />
      {!list.data && !list.error && <Skeleton className="h-96 rounded-xl" />}
      {list.data && (
        <Card className="py-0">
          {list.data.documents.length ? (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent [&>th]:text-muted-foreground">
                  <TableHead className="pl-4">File</TableHead><TableHead>Status</TableHead>
                  <TableHead className={cn(WIDE, "text-right")}>Invoices</TableHead><TableHead className={cn(WIDE, "text-right")}>Pages</TableHead>
                  <TableHead className={cn(WIDE, "text-right")}>Time taken</TableHead><TableHead className={cn(WIDE, "pr-4 pl-8")}>Uploaded</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>{list.data.documents.map((d) => <Row key={d.id} doc={d} />)}</TableBody>
            </Table>
          ) : status || name ? <Nothing icon={FileSearch} title="No documents match">Try another status or file name.</Nothing>
            : <Nothing icon={Inbox} title="No documents yet">Add some above to get started.</Nothing>}
        </Card>
      )}
      <Pager offset={offset} size={PAGE} total={total} onChange={setOffset} />
    </>
  );
}

function Row({ doc: d }: { doc: Doc }) {
  const reading = d.status === "processing" && d.page_count;
  return (
    <TableRow className="relative">
      <TableCell className="w-full max-w-0 py-3 pl-4 whitespace-normal">
        <div className="flex items-center gap-3">
          <FileIcon kind={d.kind} />
          <div className="min-w-0">
            <Link href={`/documents/${d.id}`} className="block truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{d.filename}</Link>
            <span className={cn("block text-xs", d.error ? "text-destructive" : "text-muted-foreground")}>{d.error ?? `${d.kind.toUpperCase()}, ${size(d.size_bytes)}`}</span>
          </div>
        </div>
      </TableCell>
      <TableCell className="min-w-36 pr-4">
        <Status value={d.status} />
        {reading ? <Progress className="mt-2 h-1.5" value={(d.pages_done / d.page_count!) * 100} aria-label={`Reading ${d.filename}`} /> : null}
        {d.llm_status === "pending" && <span className="mt-1 block text-xs text-muted-foreground">AI is checking</span>}
      </TableCell>
      <TableCell className={cn(WIDE, "text-right tabular-nums")}>
        {d.invoice_count ? d.invoice_count.toLocaleString("en") : "–"}
        {d.review_count > 0 && d.invoice_count > 1 && <span className="block text-xs text-warning">{d.review_count.toLocaleString("en")} to review</span>}
      </TableCell>
      <TableCell className={cn(WIDE, "text-right tabular-nums")}>{reading ? `${d.pages_done} of ${d.page_count}` : d.page_count?.toLocaleString("en") ?? "–"}</TableCell>
      <TableCell className={cn(WIDE, "text-right tabular-nums")}>{d.status === "failed" ? "–" : seconds(d.processing_seconds) || "–"}</TableCell>
      <TableCell className={cn(WIDE, "pr-4 pl-8 text-muted-foreground tabular-nums")}>{time(d.created_at)}</TableCell>
    </TableRow>
  );
}

const MAX_MB = process.env.NEXT_PUBLIC_MAX_UPLOAD_MB ?? "500"; // as MAX_UPLOAD_MB in the backend
function Uploader({ onDone }: { onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [results, setResults] = useState<UploadResult[]>([]);
  const [error, setError] = useState<unknown>(null);

  async function start(files: File[]) {
    if (!files.length || progress !== null) return;
    setError(null);
    setResults([]);
    setProgress(0);
    try {
      setResults(await upload(files, setProgress));
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  }
  const queued = results.filter((r) => r.status === "queued").length;
  return (
    <section aria-label="Upload">
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); start([...e.dataTransfer.files]); }}
        className={cn("mb-4 flex min-h-32 flex-wrap items-center gap-x-5 gap-y-4 rounded-xl border-2 border-dashed border-input bg-card p-6 transition-colors", over && "border-primary bg-accent")}>
        <span className="grid size-12 place-items-center rounded-xl bg-accent text-accent-foreground"><CloudUpload className="size-6" aria-hidden /></span>
        <div className="min-w-60 flex-1">
          {progress === null ? (
            <><p className="font-medium">Drop files here</p><p className="text-sm text-muted-foreground">PDF, JPG, PNG, TIFF, Excel or CSV, up to {MAX_MB} MB each</p></>
          ) : (
            <><p className="mb-2 font-medium tabular-nums">{progress < 1 ? `Uploading, ${Math.round(progress * 100)}%` : "Checking files"}</p>
              <Progress className="h-1.5 max-w-md" value={progress * 100} aria-label="Uploading" /></>
          )}
        </div>
        <input ref={input} id="files" type="file" multiple accept={ACCEPT} disabled={progress !== null} className="peer sr-only"
          onChange={(e) => start([...(e.target.files ?? [])])} />
        <label htmlFor="files" className={cn(buttonVariants({ size: "lg" }), "cursor-pointer px-4 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 peer-disabled:pointer-events-none peer-disabled:opacity-50")}>Choose files</label>
      </div>
      <Problem error={error} />
      <div aria-live="polite">
        {queued > 0 && <Notice tone="good">{plural(queued, "file")} added.</Notice>}
        {results.filter((r) => r.status !== "queued").map((r, i) => (
          <Notice key={i} tone={r.status === "rejected" ? "bad" : "warn"}>
            <strong className="font-medium">{r.filename}</strong>: {r.message} {r.document_id && <Link className="underline underline-offset-3" href={`/documents/${r.document_id}`}>Open it</Link>}
          </Notice>
        ))}
      </div>
    </section>
  );
}
