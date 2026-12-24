"use client";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Problem } from "@/components/ui";
import { get, send, type Brief, type Crosscheck, type Doc } from "@/lib/api";
import { money, plural, time } from "@/lib/format";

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
      <h1>Cross-check two documents</h1>
      <p className="lead">Compare invoices in a PDF with another PDF or with a spreadsheet, and see what differs or is missing.</p>
      <div className="pick">
        <Picker label="First document" value={left} other={right} onPick={setLeft} />
        <Picker label="Second document" value={right} other={left} onPick={setRight} />
        <button className="primary" disabled={!left || !right || busy} onClick={run}>{busy ? "Comparing" : "Compare"}</button>
      </div>
      <Problem error={error ?? open.error} />
      {open.data && <Outcome key={open.data.id} check={open.data} />}
      {past.data && past.data.length > 0 && (
        <>
          <h2>Earlier checks</h2>
          <ul className="past">
            {past.data.map((c) => (
              <li key={c.id}><button className="plain" aria-pressed={c.id === openId} onClick={() => setOpenId(c.id)}>{c.left_name} and {c.right_name}</button>
                <span className="sub">{c.summary.mismatch} different, {c.summary.left_only + c.summary.right_only} unmatched, {c.summary.match} matching. {time(c.created_at)}</span></li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Picker({ label, value, other, onPick }: { label: string; value: Doc | null; other: Doc | null; onPick: (d: Doc | null) => void }) {
  const [q, setQ] = useState("");
  const { data } = useSWR(value ? null : `/documents?limit=8&q=${encodeURIComponent(q)}`, get<{ documents: Doc[] }>, { keepPreviousData: true });
  if (value) return <div className="picker"><span className="label">{label}</span><div className="picked"><strong>{value.filename}</strong><button onClick={() => onPick(null)}>Change</button></div></div>;
  const options = (data?.documents ?? []).filter((d) => d.id !== other?.id && (d.status === "completed" || d.status === "needs_review"));
  return (
    <div className="picker">
      <label>{label}<input type="search" value={q} placeholder="Find by file name" onChange={(e) => setQ(e.target.value)} /></label>
      <ul>
        {options.map((d) => <li key={d.id}><button onClick={() => onPick(d)}>{d.filename}<span className="sub">{plural(d.invoice_count, "invoice")}</span></button></li>)}
        {data && !options.length && <li className="sub">No processed document found.</li>}
      </ul>
    </div>
  );
}

function Outcome({ check }: { check: Crosscheck }) {
  const first = (Object.keys(KINDS) as Kind[]).find((k) => check.summary[k] > 0) ?? "match";
  const [kind, setKind] = useState<Kind>(first);
  const [limit, setLimit] = useState(SHOWN);
  const rows = check.results.filter((r) => r.status === kind);
  const problems = check.summary.mismatch + check.summary.left_only + check.summary.right_only;
  const link = (side: "left" | "right", b: Brief) => (
    <Link href={`/documents/${side === "left" ? check.left_id : check.right_id}?invoice=${b.seq}`}>{b.invoice_number ?? "No invoice number"}</Link>
  );
  return (
    <section className="outcome">
      <h2>{problems ? `${plural(problems, "invoice")} to look at` : "Everything matches"}</h2>
      <p className="hint">{check.left_name} compared with {check.right_name}</p>
      <div className="tabs" role="group" aria-label="Show">
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setLimit(SHOWN); }}>{KINDS[k]} <span className="count">{check.summary[k]}</span></button>
        ))}
      </div>
      {!rows.length && <p className="empty">None.</p>}
      {rows.slice(0, limit).map((r) => {
        const b = (r.left ?? r.right)!;
        return (
          <article key={`${r.left?.id}${r.right?.id}`} className="pair">
            <header>
              {r.left && link("left", r.left)}
              {r.right && (!r.left || r.left.invoice_number !== r.right.invoice_number) && link("right", r.right)}
              <span>{b.supplier_name}</span><strong>{money(b.total, b.currency)}</strong>
            </header>
            {r.matched_by === "similar details" && <p className="hint">The numbers differ. Paired because the other details agree.</p>}
            {r.differences.length > 0 && (
              <table>
                <thead><tr><th></th><th>{check.left_name}</th><th>{check.right_name}</th></tr></thead>
                <tbody>{r.differences.map((x, i) => (
                  <tr key={i}><th scope="row">{x.label}</th><td>{x.left ?? "Missing"}</td><td>{x.right ?? "Missing"}{x.delta && <span className="sub">Difference {money(x.delta)}</span>}</td></tr>
                ))}</tbody>
              </table>
            )}
          </article>
        );
      })}
      {rows.length > limit && <button onClick={() => setLimit(limit + SHOWN)}>Show more ({rows.length - limit} left)</button>}
    </section>
  );
}
