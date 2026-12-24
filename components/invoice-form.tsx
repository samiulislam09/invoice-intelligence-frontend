"use client";
import { useState } from "react";
import { Problem, Status } from "@/components/ui";
import { FIELDS, send, type Evidence, type Field, type Invoice, type LineItem } from "@/lib/api";
import { date, LABELS, SOURCES } from "@/lib/format";

const AMOUNTS = new Set<Field>(["subtotal", "discount", "shipping", "tax", "total"]);
const OPTIONAL = new Set<Field>(["discount", "shipping"]);
const PARTS = ["description", "quantity", "unit_price", "amount"] as const;
const REVIEW_BELOW = 0.7;
type Row = Record<(typeof PARTS)[number], string>;

const SURE = 0.9;

function jump(field: string) {
  const target = document.getElementById(field);
  target?.scrollIntoView({ block: "center" });
  if (target instanceof HTMLInputElement) target.focus({ preventScroll: true });
}
const toRow = (i: LineItem): Row => ({
  description: i.description ?? "", quantity: trim(i.quantity), unit_price: trim(i.unit_price, 2), amount: i.amount ?? "",
});
/** 12.5000 is stored, 12.50 is shown. */
function trim(value: string | null, keep = 0): string {
  if (!value?.includes(".")) return value ?? "";
  const [whole, part] = value.split(".");
  const short = part.replace(/0+$/, "").padEnd(keep, "0");
  return short ? `${whole}.${short}` : whole;
}

export function InvoiceForm({ invoice, onFocus, onSaved }: { invoice: Invoice; onFocus: (e: Evidence | null) => void; onSaved: () => void }) {
  const [edits, setEdits] = useState<Partial<Record<Field, string>>>({});
  const [rows, setRows] = useState<Row[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState("");
  const dirty = Object.keys(edits).length > 0 || rows !== null;
  const shownRows = rows ?? invoice.line_items.map(toRow);
  const rowIssues = invoice.issues.filter((i) => i.field === "line_items");

  function edit(field: Field, value: string) {
    setSaved("");
    setEdits((old) => {
      const next = { ...old, [field]: value };
      if (value === (invoice[field] ?? "")) delete next[field];
      return next;
    });
  }
  function editRow(index: number, part: keyof Row, value: string) {
    setSaved("");
    setRows(shownRows.map((r, i) => (i === index ? { ...r, [part]: value } : r)));
  }
  async function run(action: () => Promise<unknown>, done: string) {
    setSaving(true);
    setError(null);
    try {
      await action();
      setEdits({});
      setRows(null);
      setSaved(done);
      onSaved();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  }
  function save(extra: Partial<Record<Field, string>> = {}) {
    const body: Record<string, unknown> = {};
    for (const [field, value] of Object.entries({ ...edits, ...extra })) body[field] = clean(value, AMOUNTS.has(field as Field));
    if (rows) {
      body.line_items = rows.filter((r) => PARTS.some((p) => r[p].trim()))
        .map((r) => Object.fromEntries(PARTS.map((p) => [p, clean(r[p], p !== "description")])));
    }
    return run(() => send("PATCH", `/invoices/${invoice.id}`, body), "Saved and checked again.");
  }

  const toCheck = invoice.status === "approved" ? [] : invoice.issues.filter((i) => i.severity !== "info");
  return (
    <form className="invoice" onSubmit={(e) => { e.preventDefault(); if (dirty) save(); }}>
      <div className="formhead">
        <h2>{invoice.invoice_number ?? "No invoice number"}</h2>
        <Status value={invoice.status} />
      </div>
      {toCheck.length > 0 && (
        <div className="notice warn">
          <strong>{toCheck.length === 1 ? "One thing to check" : `${toCheck.length} things to check`}</strong>
          <ul className="checks">
            {toCheck.slice(0, 8).map((i, n) => (
              <li key={n}>{i.field ? <button type="button" onClick={() => jump(i.field!)}>{i.message}</button> : i.message}</li>
            ))}
            {toCheck.length > 8 && <li>and {toCheck.length - 8} more below</li>}
          </ul>
        </div>
      )}
      <div className="fields">
        {FIELDS.map((field) => {
          const evidence = invoice.evidence[field];
          const issues = invoice.issues.filter((i) => i.field === field);
          const worst = issues.some((i) => i.severity === "error") ? "bad" : issues.some((i) => i.severity === "warning") ? "warn" : "";
          if (OPTIONAL.has(field) && invoice[field] == null && edits[field] === undefined && !issues.length) {
            return <button type="button" key={field} className="addfield" onClick={() => setEdits((old) => ({ ...old, [field]: "" }))}>Add {LABELS[field].toLowerCase()}</button>;
          }
          return (
            <div key={field} className={`field ${worst} ${AMOUNTS.has(field) ? "amount" : ""}`}>
              <label htmlFor={field}>{LABELS[field]}</label>
              <input id={field} type={field === "invoice_date" ? "date" : "text"} inputMode={AMOUNTS.has(field) ? "decimal" : undefined}
                value={edits[field] ?? invoice[field] ?? ""} placeholder={field === "invoice_date" ? undefined : "Not found"} aria-describedby={`${field}-note`}
                title={evidence && invoice[field] != null ? `${SOURCES[evidence.source]}: ${evidence.raw || invoice[field]}` : undefined}
                onFocus={() => onFocus(evidence ?? null)} onChange={(e) => edit(field, field === "currency" ? e.target.value.toUpperCase() : e.target.value)} />
              <div id={`${field}-note`} className="note">
                {issues.map((i) => <p key={i.code} className={i.severity}>{i.message}</p>)}
                {evidence?.options && invoice.invoice_date == null && (
                  <p className="choices">{evidence.options.map((o) => <button type="button" key={o} disabled={saving} onClick={() => save({ invoice_date: o })}>{date(o)}</button>)}</p>
                )}
                {evidence && invoice[field] != null && (evidence.confidence < SURE || evidence.source === "llm" || evidence.source === "manual") && (
                  <p className="origin">{SOURCES[evidence.source]}{evidence.source !== "manual" && `, ${Math.round(evidence.confidence * 100)}% sure`}
                    {evidence.confidence < REVIEW_BELOW && evidence.raw && `. Printed as "${evidence.raw}"`}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <h3 id="line_items">Line items</h3>
      {rowIssues.map((i, n) => <p key={n} className="notice warn">{i.message}</p>)}
      {shownRows.length > 0 ? (
        <div className="tablebox">
          <table className="items">
            <thead><tr><th>Description</th><th className="num">Quantity</th><th className="num">Unit price</th><th className="num">Amount</th><th><span className="sr">Remove</span></th></tr></thead>
            <tbody>
              {shownRows.map((row, i) => (
                <tr key={i}>
                  {PARTS.map((part) => (
                    <td key={part}><input aria-label={`Line ${i + 1} ${part.replace("_", " ")}`} className={part === "description" ? "" : "num"} title={part === "description" ? row[part] : undefined}
                      inputMode={part === "description" ? undefined : "decimal"} value={row[part]} onChange={(e) => editRow(i, part, e.target.value)} /></td>
                  ))}
                  <td><button type="button" className="plain" aria-label={`Remove line ${i + 1}`} onClick={() => { setSaved(""); setRows(shownRows.filter((_, n) => n !== i)); }}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty small">No line items were found.</p>}
      <button type="button" className="plain" onClick={() => setRows([...shownRows, { description: "", quantity: "", unit_price: "", amount: "" }])}>Add a line</button>

      <Problem error={error} />
      <div className="savebar">
        <button className="primary" disabled={!dirty || saving}>Save changes</button>
        {dirty ? <button type="button" disabled={saving} onClick={() => { setEdits({}); setRows(null); setError(null); }}>Undo</button>
          : invoice.status === "needs_review" && <button type="button" disabled={saving} onClick={() => run(() => send("POST", `/invoices/${invoice.id}/approve`), "Approved.")}>Approve as it is</button>}
        <span role="status">{saved}</span>
      </div>
    </form>
  );
}

function clean(value: string, amount: boolean): string | null {
  const text = amount ? value.replace(/[,\s]/g, "") : value.trim();
  return text || null;
}
