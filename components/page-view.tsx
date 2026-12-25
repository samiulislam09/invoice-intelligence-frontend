"use client";
import { ChevronLeft, ChevronRight, FileX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { Choice, Nothing, Problem } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { get, type Doc, type Evidence, type Invoice, type PageText } from "@/lib/api";

/** The source next to the extracted values, with the value in focus marked on the page. */
export function PageView({ doc, invoice, focus, firstPage }: { doc: Doc; invoice: Invoice; focus: Evidence | null; firstPage?: number }) {
  const [page, setPage] = useState(firstPage ?? invoice.page_from);
  const shownFor = useRef(invoice.id);
  const [mode, setMode] = useState<"image" | "text">("image");
  const [broken, setBroken] = useState(false);
  const sheet = !["pdf", "image"].includes(doc.kind);
  useEffect(() => {
    if (shownFor.current === invoice.id) return;
    shownFor.current = invoice.id;
    setPage(invoice.page_from);
    setBroken(false);
  }, [invoice.id, invoice.page_from]);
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
          !current ? !text.error && <Skeleton className="m-4 h-64" /> : sheet ? <Sheet key={current.page_no} text={current.text} firstRow={current.first_row ?? 1} source={(focus ?? Object.values(invoice.evidence).find((e) => e.raw))?.raw ?? ""} exact={focus != null} /> : (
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

/** Finds the cell a value came from: "Register!H2: 20817.21", or "Total 59673.54" in a sheet laid out like a form. */
function locate(rows: string[][], firstRow: number, source: string): [number, number] | null {
  const ref = /!([A-Z]+)(\d+): /.exec(source);
  if (ref) {
    const row = Number(ref[2]) - firstRow;
    const column = [...ref[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
    return rows[row] ? [row, column] : null;
  }
  const row = source ? rows.findIndex((r) => r.filter(Boolean).join(" ").includes(source)) : -1;
  return row < 0 ? null : [row, rows[row].findLastIndex((c) => c !== "" && source.endsWith(c))];
}

function Sheet({ text, firstRow, source, exact }: { text: string; firstRow: number; source: string; exact: boolean }) {
  const table = useRef<HTMLTableElement>(null);
  const rows = useMemo(() => text.split("\n").map((r) => r.split("\t")), [text]);
  const [row, column] = useMemo(() => locate(rows, firstRow, source), [rows, firstRow, source]) ?? [-1, -1];

  // Scroll only the frame around the table, never the whole page.
  useEffect(() => {
    const frame = table.current?.parentElement;
    const tr = table.current?.rows[row];
    if (!frame || !tr) return;
    const cell = exact ? tr.cells[column + 1] : undefined; // the first cell is the row number
    frame.scrollTo({
      top: tr.offsetTop - frame.clientHeight / 2,
      left: cell ? cell.offsetLeft + cell.offsetWidth / 2 - frame.clientWidth / 2 : 0,
    });
  }, [row, column, exact]);

  return (
    <table ref={table} className="relative border-collapse bg-card text-xs"><tbody>
      {rows.map((cells, i) => (
        <tr key={i} className={i === row ? "bg-amber-50" : undefined}>
          <th scope="row" className="sticky left-0 border bg-muted px-2 text-right font-normal text-muted-foreground tabular-nums">{firstRow + i}</th>
          {cells.map((c, j) => <td key={j} className={`border px-2 py-1 whitespace-nowrap ${exact && i === row && j === column ? "bg-amber-300/35 outline-2 -outline-offset-2 outline-amber-600" : ""}`}>{c}</td>)}
        </tr>
      ))}
    </tbody></table>
  );
}
