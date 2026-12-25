"use client";
import { Braces, ChevronLeft, ChevronRight, CircleCheck, Download, RotateCw, Trash2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import useSWR from "swr";
import { InvoiceForm } from "@/components/invoice-form";
import { PageView } from "@/components/page-view";
import { FileIcon, Nothing, Notice, Problem, Status } from "@/components/common";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { FIELDS, get, send, type DocDetail, type Evidence, type Invoice } from "@/lib/api";
import { plural, seconds, time } from "@/lib/format";

const CHUNK = 100;

export default function Page() {
  return <Suspense fallback={<Loading />}><Review /></Suspense>;
}

function Review() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const wanted = Number(params.get("invoice")) || 1;
  const firstPage = Number(params.get("page")) || undefined;
  const router = useRouter();
  const [index, setIndex] = useState(Math.max(0, wanted - 1));
  const [onlyReview, setOnlyReview] = useState(false);
  const [focus, setFocus] = useState<Evidence | null>(null);
  const [error, setError] = useState<unknown>(null);

  const busy = (d?: DocDetail) => d && (d.status === "queued" || d.status === "processing" || d.llm_status === "pending");
  const doc = useSWR(`/documents/${id}`, get<DocDetail>, { refreshInterval: (d) => (busy(d) ? 1000 : 0) });
  const d = doc.data;
  const ready = d && (d.status === "completed" || d.status === "needs_review");
  const start = Math.floor(index / CHUNK) * CHUNK;
  // llm_status is part of the key so values filled in by Gemini appear without a reload.
  const key = ready ? `/documents/${id}/result?limit=${CHUNK}&offset=${start}${onlyReview ? "&status=needs_review" : ""}#${d.llm_status}` : null;
  const result = useSWR(key, (k: string) => get<{ total: number; invoices: Invoice[] }>(k.split("#")[0]), { keepPreviousData: true });

  const total = result.data?.total ?? 0;
  const invoice = result.data?.invoices[Math.min(index, Math.max(0, total - 1)) - start];
  // After approving the last one in the list, or with an old link, the position can be past the end.
  if (result.data && !result.isLoading && total > 0 && index >= total) setIndex(total - 1);
  const go = (n: number) => { setIndex(n); setFocus(null); };
  const reload = () => { doc.mutate(); result.mutate(); };

  async function act(action: () => Promise<unknown>) {
    setError(null);
    try { await action(); } catch (e) { setError(e); }
  }
  if (doc.error) return <><Problem error={doc.error} /><Button asChild variant="outline"><Link href="/">Back to documents</Link></Button></>;
  if (!d) return <Loading />;

  return (
    <>
      <Link href="/" className="mb-3 inline-flex items-center gap-1 rounded-md text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"><ChevronLeft className="size-4" aria-hidden />Documents</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <FileIcon kind={d.kind} />
          <div className="min-w-0">
            <h1 className="text-2xl leading-9 font-semibold tracking-tight wrap-anywhere">{d.filename}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums">
              <Status value={d.status} />
              {d.page_count != null && <span>{plural(d.page_count, d.kind === "pdf" || d.kind === "image" ? "page" : "part")}</span>}
              {ready && <span>{plural(d.invoice_count, "invoice")}</span>}
              {ready && d.processing_seconds != null && <span>Processed in {seconds(d.processing_seconds)}</span>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><a href={`/api/documents/${id}/file`}><Download />Original</a></Button>
          <Button asChild variant="outline"><a href={`/api/documents/${id}/export`}><Braces />JSON</a></Button>
          <Confirm label="Reprocess" icon={RotateCw} title="Read the file again?" text="This replaces all results and corrections."
            onYes={() => act(async () => { await send("POST", `/documents/${id}/reprocess`); setIndex(0); setFocus(null); doc.mutate(); })} />
          <Confirm label="Delete" icon={Trash2} title="Delete this document?" text="The file, its results and your corrections are deleted for good." danger
            onYes={() => act(async () => { await send("DELETE", `/documents/${id}`); router.push("/"); })} />
        </div>
      </div>
      <Problem error={error ?? result.error} />
      {d.error && <Notice tone={d.status === "failed" ? "bad" : "warn"}>{d.error}</Notice>}
      {busy(d) && !ready && (
        <Card className="mx-auto mt-10 max-w-md px-6 py-8">
          <p role="status" className="text-center font-medium tabular-nums">{d.status === "queued" ? "Waiting for a free worker" : d.page_count ? `Reading page ${Math.min(d.pages_done + 1, d.page_count)} of ${d.page_count}` : "Opening the file"}</p>
          <Progress className="h-1.5" value={d.page_count ? (d.pages_done / d.page_count) * 100 : 0} aria-label="Progress" />
        </Card>
      )}
      {d.llm_status === "pending" && ready && <Notice tone="busy">Gemini is checking values the rules were unsure about. You can already work with the rest.</Notice>}

      {ready && (d.invoice_count > 1 || onlyReview) && (
        <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-1 text-sm">
            <Button variant="outline" size="icon" disabled={index === 0} onClick={() => go(index - 1)} aria-label="Previous invoice"><ChevronLeft /></Button>
            <Label htmlFor="position" className="ml-2">Invoice</Label>
            <Position value={Math.min(index + 1, total)} max={total} onChange={(n) => go(n - 1)} />
            <span className="mr-2 text-muted-foreground tabular-nums">of {total.toLocaleString("en")}</span>
            <Button variant="outline" size="icon" disabled={index >= total - 1} onClick={() => go(index + 1)} aria-label="Next invoice"><ChevronRight /></Button>
          </div>
          <Label className="cursor-pointer font-normal"><Checkbox className="bg-card" checked={onlyReview} onCheckedChange={(on) => { setOnlyReview(on === true); go(0); }} />Only those that need review ({d.review_count.toLocaleString("en")})</Label>
        </div>
      )}
      {ready && onlyReview && result.data && total === 0 && <Card><Nothing icon={CircleCheck} title="Nothing left to review">Every invoice in this document is valid or approved.</Nothing></Card>}
      {ready && invoice && isBlank(invoice) && <Notice tone="warn">No invoice was found in this document. If there is one, you can fill it in by hand.</Notice>}
      {ready && invoice && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <PageView doc={d} invoice={invoice} focus={focus} firstPage={firstPage} />
          <InvoiceForm key={invoice.id} invoice={invoice} onFocus={setFocus} onSaved={reload} />
        </div>
      )}
      <details className="mt-8 text-sm">
        <summary className="w-fit cursor-pointer rounded-md font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">Processing history</summary>
        <ol className="mt-3 space-y-1.5 text-muted-foreground">{d.events.map((e, i) => <li key={i} className="flex gap-4"><time className="w-28 shrink-0 tabular-nums">{time(e.created_at)}</time><span className="text-foreground">{e.message}</span></li>)}</ol>
      </details>
    </>
  );
}

const isBlank = (i: Invoice) => FIELDS.every((f) => i[f] == null) && !i.line_items.length;

/** Moves as soon as a valid number is typed. Until the field is left, it can also be empty or out of range. */
function Position({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Input id="position" type="number" min={1} max={max} className="mx-1 w-20 bg-card text-center tabular-nums" value={typed ?? value} onBlur={() => setTyped(null)}
      onChange={(e) => { setTyped(e.target.value); const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= max) onChange(n); }} />
  );
}

function Loading() {
  return <div aria-busy="true" aria-label="Loading"><Skeleton className="mb-6 h-16 max-w-md" /><div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-[36rem] rounded-xl" /><Skeleton className="h-[36rem] rounded-xl" /></div></div>;
}

function Confirm({ label, icon: Icon, title, text, danger, onYes }: { label: string; icon: LucideIcon; title: string; text: string; danger?: boolean; onYes: () => void }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button variant={danger ? "destructive" : "outline"}><Icon />{label}</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{text}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction variant={danger ? "destructive" : "default"} onClick={onYes}>{label}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
