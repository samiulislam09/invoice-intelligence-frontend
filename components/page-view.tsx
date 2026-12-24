"use client";
import { ChevronLeft, ChevronRight, FileX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Choice, Nothing, Problem } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { get, type Doc, type Evidence, type Invoice, type PageText } from "@/lib/api";

/** The source next to the extracted values, with the value in focus marked on the page. */
export function PageView({ doc, invoice, focus }: { doc: Doc; invoice: Invoice; focus: Evidence | null }) {
  const [page, setPage] = useState(invoice.page_from);
  const [mode, setMode] = useState<"image" | "text">("image");
  const [broken, setBroken] = useState(false);
  const sheet = !["pdf", "image"].includes(doc.kind);
  useEffect(() => { setPage(invoice.page_from); setBroken(false); }, [invoice.id, invoice.page_from]);
  useEffect(() => { if (focus?.page) { setPage(focus.page); setBroken(false); } }, [focus]);

  const asText = sheet || mode === "text";
  const text = useSWR(asText ? `/documents/${doc.id}/pages?limit=1&offset=${page - 1}` : null, get<PageText[]>);
  const current = text.data?.[0];
  const box = !asText && focus?.page === page ? focus.bbox : null;
  const last = doc.page_count ?? 1;

  // Long pages scroll inside their own frame, so bring the marked value into view there.
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = frame.current;
    if (el && box) el.scrollTo({ top: box[1] * el.scrollHeight - el.clientHeight / 2, behavior: "smooth" });
  }, [box]);

  return (
    <Card aria-label="Source document" role="region" className="gap-0 py-0 lg:sticky lg:top-18">
      <div className="flex h-13 items-center gap-1 border-b px-3">
        <Button variant="ghost" size="icon" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft /></Button>
        <span className="text-sm tabular-nums">{sheet && current?.label ? `${current.label}, part` : "Page"} {page} of {last}</span>
        <Button variant="ghost" size="icon" disabled={page >= last} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight /></Button>
        {!sheet && <Choice label="View" className="ml-auto" value={mode} onChange={setMode} options={[["image", "Page"], ["text", "Text"]]} />}
      </div>
      {text.error && <div className="p-3 pb-0"><Problem error={text.error} /></div>}
      <div ref={frame} className="overflow-auto bg-muted/60 lg:max-h-[calc(100dvh-8.75rem)]">
        {asText ? (
          !current ? !text.error && <Skeleton className="m-4 h-64" /> : sheet ? <Sheet text={current.text} /> : (
            <div className="bg-card p-4">
              {current.ocr_confidence != null && <p className="mb-3 text-muted-foreground">Read with OCR, {Math.round(current.ocr_confidence * 100)}% confidence.</p>}
              <pre className="font-mono text-xs/relaxed whitespace-pre-wrap">{current.error ?? (current.text || "This page has no text.")}</pre>
            </div>
          )
        ) : broken ? <Nothing icon={FileX} title="This page can't be displayed" /> : (
          <div className="relative m-3 min-h-60 bg-white shadow-sm ring-1 ring-foreground/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="block w-full" src={`/api/documents/${doc.id}/pages/${page}/image`} alt={`Page ${page} of ${doc.filename}`} onError={() => setBroken(true)} />
            {box && <span className="pointer-events-none absolute rounded-xs bg-amber-300/35 outline-2 outline-offset-2 outline-amber-600" style={{
              left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${(box[2] - box[0]) * 100}%`, height: `${(box[3] - box[1]) * 100}%`,
            }} />}
          </div>
        )}
      </div>
    </Card>
  );
}

function Sheet({ text }: { text: string }) {
  return (
    <table className="border-collapse bg-card text-xs"><tbody>
      {text.split("\n").map((row, i) => (
        <tr key={i}><th scope="row" className="sticky left-0 border bg-muted px-2 text-right font-normal text-muted-foreground tabular-nums">{i + 1}</th>
          {row.split("\t").map((c, j) => <td key={j} className="border px-2 py-1 whitespace-nowrap">{c}</td>)}</tr>
      ))}
    </tbody></table>
  );
}
