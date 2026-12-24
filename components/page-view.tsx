"use client";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Problem } from "@/components/ui";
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

  return (
    <section className="source" aria-label="Source document">
      <div className="sourcebar">
        <button disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">‹</button>
        <span>{sheet && current?.label ? `${current.label}, part` : "Page"} {page} of {last}</span>
        <button disabled={page >= last} onClick={() => setPage(page + 1)} aria-label="Next page">›</button>
        {!sheet && (
          <div className="tabs" role="group" aria-label="View">
            <button aria-pressed={mode === "image"} onClick={() => setMode("image")}>Page</button>
            <button aria-pressed={mode === "text"} onClick={() => setMode("text")}>Text</button>
          </div>
        )}
      </div>
      <Problem error={text.error} />
      {asText ? (
        current && (sheet ? <Sheet text={current.text} /> : (
          <>
            {current.ocr_confidence != null && <p className="hint">Read with OCR, {Math.round(current.ocr_confidence * 100)}% confidence.</p>}
            <pre>{current.error ?? (current.text || "This page has no text.")}</pre>
          </>
        ))
      ) : broken ? <p className="empty">This page can&apos;t be displayed.</p> : (
        <div className="paper">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/documents/${doc.id}/pages/${page}/image`} alt={`Page ${page} of ${doc.filename}`} onError={() => setBroken(true)} />
          {box && <span className="box" style={{
            left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${(box[2] - box[0]) * 100}%`, height: `${(box[3] - box[1]) * 100}%`,
          }} />}
        </div>
      )}
    </section>
  );
}

function Sheet({ text }: { text: string }) {
  return (
    <div className="grid">
      <table><tbody>{text.split("\n").map((row, i) => <tr key={i}>{row.split("\t").map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>
    </div>
  );
}
