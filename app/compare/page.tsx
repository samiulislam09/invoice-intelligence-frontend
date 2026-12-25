"use client";
import { CircleCheck, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Choice, FileIcon, Nothing, Problem, Title } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { get, send, type Brief, type Crosscheck, type Doc } from "@/lib/api";
import { money, plural, time } from "@/lib/format";
import { cn } from "@/lib/utils";

const SHOWN = 100;
const KINDS = { mismatch: "Different", left_only: "Only in first", right_only: "Only in second", match: "Matching" } as const;
type Kind = keyof typeof KINDS;

export default function Compare() {
  const [left, setLeft] = useState<Doc | null>(null);
  const [right, setRight] = useState<Doc | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const past = useSWR("/crosschecks", get<Omit<Crosscheck, "results">[]>);
  const open = useSWR(openId && `/crosschecks/${openId}`, get<Crosscheck>);

  async function run() {
    if (!left || !right) return;
    setBusy(true);
    setError(null);
    try {
      const made = await send<Crosscheck>("POST", "/crosschecks", { left_document_id: left.id, right_document_id: right.id });
      setOpenId(made.id);
      past.mutate();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Title lead="Compare invoices in a PDF with another PDF or with a spreadsheet, and see what differs or is missing.">Cross-check two documents</Title>
      <Card className="mb-8 px-5 py-5">
        <div className="grid gap-5 md:grid-cols-2">
          <Picker id="left" label="First document" value={left} other={right} onPick={setLeft} />
          <Picker id="right" label="Second document" value={right} other={left} onPick={setRight} />
        </div>
        <div><Button size="lg" className="px-5" disabled={!left || !right || busy} onClick={run}>{busy ? "Comparing" : "Compare"}</Button></div>
      </Card>
      <Problem error={error ?? open.error} />
      {open.data && <Outcome key={open.data.id} check={open.data} />}
      {past.data && past.data.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Earlier checks</h2>
          <Card className="py-0"><ul className="divide-y">
            {past.data.map((c) => (
              <li key={c.id}>
                <button aria-pressed={c.id === openId} onClick={() => setOpenId(c.id)}
                  className={cn("flex w-full cursor-pointer flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", c.id === openId && "bg-accent hover:bg-accent")}>
                  <span><span className="block font-medium wrap-anywhere">{c.left_name} and {c.right_name}</span>
                    <span className="text-muted-foreground tabular-nums">{c.summary.mismatch} different, {c.summary.left_only + c.summary.right_only} unmatched, {c.summary.match} matching</span></span>
                  <time className="text-muted-foreground tabular-nums">{time(c.created_at)}</time>
                </button>
              </li>
            ))}
          </ul></Card>
        </section>
      )}
    </>
  );
}

function Picker({ id, label, value, other, onPick }: { id: string; label: string; value: Doc | null; other: Doc | null; onPick: (d: Doc | null) => void }) {
  const [q, setQ] = useState("");
  const { data } = useSWR(value ? null : `/documents?limit=25&status=completed&status=needs_review&q=${encodeURIComponent(q)}`, get<{ documents: Doc[] }>, { keepPreviousData: true });
  if (value) return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-3 rounded-lg border border-primary/40 bg-accent p-2.5">
        <FileIcon kind={value.kind} />
        <span className="min-w-0 flex-1"><strong className="block truncate font-medium">{value.filename}</strong><span className="text-xs text-muted-foreground">{plural(value.invoice_count, "invoice")}</span></span>
        <Button variant="ghost" size="icon" aria-label={`Choose another ${label.toLowerCase()}`} onClick={() => onPick(null)}><X /></Button>
      </div>
    </div>
  );
  const options = (data?.documents ?? []).filter((d) => d.id !== other?.id);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="search" className="h-9" value={q} placeholder="Find by file name" onChange={(e) => setQ(e.target.value)} />
      <ul className="h-52 overflow-y-auto rounded-lg border p-1">
        {options.map((d) => (
          <li key={d.id}><button onClick={() => onPick(d)} className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
            <span className="truncate">{d.filename}</span><span className="shrink-0 text-xs text-muted-foreground tabular-nums">{plural(d.invoice_count, "invoice")}</span></button></li>
        ))}
        {data && !options.length && <li className="p-2.5 text-muted-foreground">No processed document found.</li>}
      </ul>
    </div>
  );
}

function Outcome({ check }: { check: Crosscheck }) {
  const first = (Object.keys(KINDS) as Kind[]).find((k) => check.summary[k] > 0) ?? "match";
  const [kind, setKind] = useState<Kind>(first);
  const [limit, setLimit] = useState(SHOWN);
  const top = useRef<HTMLElement>(null);
  // Braces matter: new browsers return a promise here, and React would take it for a clean-up function.
  useEffect(() => { top.current?.scrollIntoView({ block: "start" }); }, []);
  const rows = check.results.filter((r) => r.status === kind);
  const problems = check.summary.mismatch + check.summary.left_only + check.summary.right_only;
  const link = (side: "left" | "right", b: Brief) => (
    <Link className="font-medium text-primary underline-offset-3 hover:underline" href={`/documents/${side === "left" ? check.left_id : check.right_id}?invoice=${b.seq}`}>{b.invoice_number ?? "No invoice number"}</Link>
  );
  const names = (r: Crosscheck["results"][number]) => (
    <>
      {r.left && link("left", r.left)}
      {r.right && (!r.left || r.left.invoice_number !== r.right.invoice_number) && <>{r.left && " and "}{link("right", r.right)}</>}
      <span className="block text-muted-foreground">{(r.left ?? r.right)!.supplier_name}</span>
      {r.matched_by === "similar details" && <span className="block text-xs text-muted-foreground">Numbers differ, other details agree</span>}
    </>
  );
  return (
    <section ref={top} className="mb-10 scroll-mt-20">
      <h2 className="text-lg font-semibold">{problems ? `${plural(problems, "invoice")} to look at` : "Everything matches"}</h2>
      <p className="mb-3 text-muted-foreground wrap-anywhere">{check.left_name} compared with {check.right_name}</p>
      <Choice label="Show" className="mb-3" value={kind} onChange={(k) => { setKind(k); setLimit(SHOWN); }}
        options={(Object.keys(KINDS) as Kind[]).map((k) => [k, KINDS[k], check.summary[k]] as const)} />
      <Card className="py-0">
        {!rows.length ? <Nothing icon={CircleCheck} title="None" /> : (
          <Table>
            <TableHeader><TableRow className="hover:bg-transparent [&>th]:text-muted-foreground">
              <TableHead className="pl-4">Invoice</TableHead>
              {kind === "mismatch" ? <><TableHead>Field</TableHead><TableHead className="max-w-60 truncate">{check.left_name}</TableHead><TableHead className="max-w-60 truncate">{check.right_name}</TableHead><TableHead className="pr-4 text-right">Difference</TableHead></>
                : <TableHead className="pr-4 text-right">Total</TableHead>}
            </TableRow></TableHeader>
            <TableBody>
              {rows.slice(0, limit).map((r) => {
                const b = (r.left ?? r.right)!;
                const key = `${r.left?.id}${r.right?.id}`;
                if (kind !== "mismatch") return <TableRow key={key}><TableCell className="py-2.5 pl-4">{names(r)}</TableCell><TableCell className="pr-4 text-right tabular-nums">{money(b.total, b.currency)}</TableCell></TableRow>;
                return r.differences.map((x, i) => (
                  <TableRow key={key + i} className={cn("align-top hover:bg-transparent", i < r.differences.length - 1 && "border-0")}>
                    {i === 0 && <TableCell rowSpan={r.differences.length} className="py-2.5 pl-4 align-top">{names(r)}</TableCell>}
                    <TableCell className="py-2.5 align-top">{x.label}</TableCell>
                    <TableCell className="py-2.5 align-top whitespace-normal tabular-nums wrap-anywhere">{x.left == null ? <Missing /> : shown(x.left)}</TableCell>
                    <TableCell className="py-2.5 align-top whitespace-normal tabular-nums wrap-anywhere">{x.right == null ? <Missing /> : shown(x.right)}</TableCell>
                    <TableCell className="py-2.5 pr-4 text-right align-top font-medium tabular-nums">{x.delta ? money(x.delta) : ""}</TableCell>
                  </TableRow>
                ));
              })}
            </TableBody>
          </Table>
        )}
      </Card>
      {rows.length > limit && <Button className="mt-3" variant="outline" onClick={() => setLimit(limit + SHOWN)}>Show more ({(rows.length - limit).toLocaleString("en")} left)</Button>}
    </section>
  );
}

const shown = (value: string) => (/^-?\d+\.\d{2}$/.test(value) ? money(value) : value);
const Missing = () => <span className="text-warning">Missing</span>;
