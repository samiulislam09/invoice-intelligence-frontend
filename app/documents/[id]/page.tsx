"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import useSWR from "swr";
import { InvoiceForm } from "@/components/invoice-form";
import { PageView } from "@/components/page-view";
import { Problem, Status } from "@/components/ui";
import { get, send, type DocDetail, type Evidence, type Invoice } from "@/lib/api";
import { plural, seconds, time } from "@/lib/format";

const CHUNK = 100;

export default function Page() {
  return <Suspense><Review /></Suspense>;
}

function Review() {
  const { id } = useParams<{ id: string }>();
  const wanted = Number(useSearchParams().get("invoice") ?? 1);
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
  const go = (n: number) => { setIndex(n); setFocus(null); };
  const reload = () => { doc.mutate(); result.mutate(); };

  async function act(action: () => Promise<unknown>) {
    setError(null);
    try { await action(); } catch (e) { setError(e); }
  }
  if (doc.error) return <><Problem error={doc.error} /><Link href="/">Back to documents</Link></>;
  if (!d) return <p className="empty">Loading</p>;

  return (
    <>
      <div className="title">
        <div>
          <Link href="/" className="back">Documents</Link>
          <h1>{d.filename}</h1>
          <p className="facts">
            <Status value={d.status} />
            {d.page_count != null && <span>{plural(d.page_count, d.kind === "pdf" || d.kind === "image" ? "page" : "part")}</span>}
            {ready && <span>{plural(d.invoice_count, "invoice")}</span>}
            {d.processing_seconds != null && <span>Processed in {seconds(d.processing_seconds)}</span>}
          </p>
        </div>
        <div className="actions">
          <a className="button" href={`/api/documents/${id}/file`}>Download original</a>
          <a className="button" href={`/api/documents/${id}/result?limit=500`} target="_blank" rel="noreferrer">View JSON</a>
          <Confirm label="Reprocess" question="Read the file again? This replaces all results and corrections." yes="Reprocess"
            onYes={() => act(async () => { await send("POST", `/documents/${id}/reprocess`); setIndex(0); setFocus(null); doc.mutate(); })} />
          <Confirm label="Delete" question="Delete this document and its results?" yes="Delete"
            onYes={() => act(async () => { await send("DELETE", `/documents/${id}`); router.push("/"); })} />
        </div>
      </div>
      <Problem error={error ?? result.error} />
      {d.error && <p className={`notice ${d.status === "failed" ? "bad" : "warn"}`}>{d.error}</p>}
      {busy(d) && !ready && (
        <div className="working">
          <p>{d.status === "queued" ? "Waiting for a free worker" : d.page_count ? `Reading page ${Math.min(d.pages_done + 1, d.page_count)} of ${d.page_count}` : "Opening the file"}</p>
          <progress max={d.page_count ?? 1} value={d.page_count ? d.pages_done : undefined} aria-label="Progress" />
        </div>
      )}
      {d.llm_status === "pending" && ready && <p className="notice">Gemini is checking values the rules were unsure about. You can already work with the rest.</p>}

      {ready && (d.invoice_count > 1 || onlyReview) && (
        <div className="switcher">
          <button disabled={index === 0} onClick={() => go(index - 1)}>Previous</button>
          <label>Invoice{" "}
            <input type="number" min={1} max={total} value={Math.min(index + 1, total)} aria-label="Invoice position"
              onChange={(e) => { const n = Number(e.target.value); if (n >= 1 && n <= total) go(n - 1); }} /> of {total}</label>
          <button disabled={index >= total - 1} onClick={() => go(index + 1)}>Next</button>
          <label className="check"><input type="checkbox" checked={onlyReview} onChange={(e) => { setOnlyReview(e.target.checked); go(0); }} /> Only those that need review ({d.review_count})</label>
        </div>
      )}
      {ready && onlyReview && total === 0 && <p className="empty">Nothing left to review in this document.</p>}
      {ready && invoice && (
        <div className="split">
          <PageView doc={d} invoice={invoice} focus={focus} />
          <InvoiceForm key={invoice.id} invoice={invoice} onFocus={setFocus} onSaved={reload} />
        </div>
      )}
      <details className="history">
        <summary>Processing history</summary>
        <ol>{d.events.map((e, i) => <li key={i}><time>{time(e.created_at)}</time> {e.message}</li>)}</ol>
      </details>
    </>
  );
}

function Confirm({ label, question, yes, onYes }: { label: string; question: string; yes: string; onYes: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button onClick={() => setOpen(true)}>{label}</button>;
  return (
    <span className="confirm" role="group" aria-label={question}>
      {question} <button className="danger" autoFocus onClick={() => { setOpen(false); onYes(); }}>{yes}</button>
      <button onClick={() => setOpen(false)}>Cancel</button>
    </span>
  );
}
