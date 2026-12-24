"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import useSWR from "swr";
import { Problem, Status } from "@/components/ui";
import { get, upload, type Doc, type DocStatus, type UploadResult } from "@/lib/api";
import { plural, seconds, size, time } from "@/lib/format";

const PAGE = 25;
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.tif,.tiff,.xlsx,.xls,.csv";
const FILTERS: [DocStatus | "", string][] = [
  ["", "All"], ["needs_review", "Needs review"], ["processing", "Processing"], ["completed", "Done"], ["failed", "Failed"],
];
type Stats = { documents: Partial<Record<DocStatus, number>>; llm_enabled: boolean };

export default function Documents() {
  const [status, setStatus] = useState<DocStatus | "">("");
  const [name, setName] = useState("");
  const [offset, setOffset] = useState(0);
  const query = new URLSearchParams({ limit: String(PAGE), offset: String(offset), q: name, ...(status && { status }) });
  const working = (docs?: Doc[]) => docs?.some((d) => d.status === "queued" || d.status === "processing" || d.llm_status === "pending");
  const list = useSWR(`/documents?${query}`, get<{ total: number; documents: Doc[] }>, {
    refreshInterval: (data) => (working(data?.documents) ? 1000 : 10000),
    keepPreviousData: true,
  });
  const stats = useSWR("/stats", get<Stats>, { refreshInterval: working(list.data?.documents) ? 1000 : 10000 });
  const refresh = () => { list.mutate(); stats.mutate(); };
  const counts = stats.data?.documents ?? {};
  const total = list.data?.total ?? 0;

  return (
    <>
      <h1>Documents</h1>
      <Uploader onDone={refresh} />
      {stats.data && !stats.data.llm_enabled && (
        <p className="hint">Gemini is off because no key is set. Clear documents are still read in full; unclear values are flagged for review.</p>
      )}
      <div className="toolbar">
        <div className="tabs" role="group" aria-label="Filter by status">
          {FILTERS.map(([value, label]) => {
            const n = value ? counts[value] ?? 0 : Object.values(counts).reduce((a, b) => a + b, 0);
            return (
              <button key={value} aria-pressed={status === value} onClick={() => { setStatus(value); setOffset(0); }}>
                {label} <span className="count">{n}</span>
              </button>
            );
          })}
        </div>
        <input type="search" placeholder="Find by file name" aria-label="Find by file name" value={name}
          onChange={(e) => { setName(e.target.value); setOffset(0); }} />
      </div>
      <Problem error={list.error} />
      {list.data && (list.data.documents.length ? (
        <table className="list">
          <thead><tr><th>File</th><th>Status</th><th className="num">Invoices</th><th className="num">Pages</th><th className="num">Time taken</th><th>Uploaded</th></tr></thead>
          <tbody>{list.data.documents.map((d) => <Row key={d.id} doc={d} />)}</tbody>
        </table>
      ) : (
        <p className="empty">{status || name ? "No documents match this filter." : "No documents yet. Add some above to get started."}</p>
      ))}
      {total > PAGE && (
        <div className="pager">
          <button disabled={!offset} onClick={() => setOffset(offset - PAGE)}>Previous</button>
          <span>{offset + 1} to {Math.min(offset + PAGE, total)} of {total}</span>
          <button disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Next</button>
        </div>
      )}
    </>
  );
}

function Row({ doc: d }: { doc: Doc }) {
  const reading = d.status === "processing" && d.page_count;
  return (
    <tr>
      <td>
        <Link href={`/documents/${d.id}`} className="file">{d.filename}</Link>
        <span className="sub">{d.kind.toUpperCase()}, {size(d.size_bytes)}</span>
        {d.error && <span className="sub error">{d.error}</span>}
      </td>
      <td>
        <Status value={d.status} />
        {reading ? <progress max={d.page_count!} value={d.pages_done} aria-label={`Reading ${d.filename}`} /> : null}
        {d.llm_status === "pending" && <span className="sub">Gemini is checking unclear values</span>}
      </td>
      <td className="num">{d.invoice_count || "–"}{d.review_count > 0 && d.invoice_count > 1 && <span className="sub">{d.review_count} to review</span>}</td>
      <td className="num">{reading ? `${d.pages_done} of ${d.page_count}` : d.page_count ?? "–"}</td>
      <td className="num">{seconds(d.processing_seconds) || "–"}</td>
      <td className="when">{time(d.created_at)}</td>
    </tr>
  );
}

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
    <section>
      <div className={`drop ${over ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); start([...e.dataTransfer.files]); }}>
        <input ref={input} id="files" type="file" multiple accept={ACCEPT} disabled={progress !== null}
          onChange={(e) => start([...(e.target.files ?? [])])} />
        {progress === null ? (
          <><label htmlFor="files" className="button primary">Choose files</label><span>or drop them here. PDF, JPG, PNG, TIFF, Excel or CSV, up to 500 MB each.</span></>
        ) : (
          <><progress max={1} value={progress} aria-label="Uploading" /><span>{progress < 1 ? `Uploading, ${Math.round(progress * 100)}%` : "Checking files"}</span></>
        )}
      </div>
      <Problem error={error} />
      <div aria-live="polite">
        {queued > 0 && <p className="notice good">{plural(queued, "file")} added.</p>}
        {results.filter((r) => r.status !== "queued").map((r, i) => (
          <p key={i} className={`notice ${r.status === "rejected" ? "bad" : "warn"}`}>
            <strong>{r.filename}</strong>: {r.message} {r.document_id && <Link href={`/documents/${r.document_id}`}>Open it</Link>}
          </p>
        ))}
      </div>
    </section>
  );
}
