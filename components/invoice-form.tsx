"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Notice, Problem, Status } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FIELDS, send, type Evidence, type Field, type Invoice, type LineItem } from "@/lib/api";
import { date, LABELS, SOURCES } from "@/lib/format";
import { cn } from "@/lib/utils";

const AMOUNTS = new Set<Field>(["subtotal", "discount", "shipping", "tax", "total"]);
const DETAILS: Field[] = ["invoice_number", "invoice_date", "currency", "supplier_name", "customer_name"];
const OPTIONAL = new Set<Field>(["discount", "shipping"]);
const PARTS = ["description", "quantity", "unit_price", "amount"] as const;
const REVIEW_BELOW = 0.7;
type Row = Record<(typeof PARTS)[number], string>;

const SURE = 0.9;

function jump(field: string) {
  const target = document.getElementById(field);
  if (target) target.style.scrollMarginBlock = "6rem"; // clear of the page header and the save bar
  target?.scrollIntoView({ block: "nearest" }); // as little as possible, so the source stays in view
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
  function row(field: Field) {
    const amount = AMOUNTS.has(field);
    const evidence = invoice.evidence[field];
    const issues = invoice.issues.filter((i) => i.field === field);
    const serious = issues.some((i) => i.severity !== "info");
    if (OPTIONAL.has(field) && invoice[field] == null && edits[field] === undefined && !issues.length) return null;
    const unsure = evidence && invoice[field] != null && (evidence.confidence < SURE || evidence.source === "llm" || evidence.source === "manual");
    return (
      <div key={field} className={cn(amount ? "grid grid-cols-[1fr_11rem] items-center gap-x-4 gap-y-1" : "flex flex-col gap-1.5", !amount && field.endsWith("_name") && "sm:col-span-3")}>
        <Label htmlFor={field} className={cn("text-muted-foreground", field === "total" && "text-base font-semibold text-foreground")}>{LABELS[field]}</Label>
        <Input id={field} type={field === "invoice_date" ? "date" : "text"} inputMode={amount ? "decimal" : undefined}
          className={cn("h-9 bg-card", amount && "text-right tabular-nums", field === "total" && "font-semibold", serious && !issues.some((i) => i.severity === "error") && "border-warning")}
          aria-invalid={issues.some((i) => i.severity === "error") || undefined} aria-describedby={`${field}-note`}
          value={edits[field] ?? invoice[field] ?? ""} placeholder={field === "invoice_date" ? undefined : "Not found"}
          title={evidence && invoice[field] != null ? `${SOURCES[evidence.source]}: ${evidence.raw || invoice[field]}` : undefined}
          onFocus={() => onFocus(evidence ?? null)} onChange={(e) => edit(field, field === "currency" ? e.target.value.toUpperCase() : e.target.value)} />
        <div id={`${field}-note`} className={cn("text-xs empty:hidden", amount && "col-span-2 text-right")}>
          {issues.map((i) => <p key={i.code} className={i.severity === "error" ? "text-destructive" : i.severity === "warning" ? "text-warning" : "text-muted-foreground"}>{i.message}</p>)}
          {evidence?.options && invoice.invoice_date == null && (
            <p className="mt-1.5 flex flex-wrap gap-2">{evidence.options.map((o) => <Button type="button" variant="outline" size="sm" key={o} disabled={saving} onClick={() => save({ invoice_date: o })}>{date(o)}</Button>)}</p>
          )}
          {unsure && (
            <p className="text-muted-foreground">{SOURCES[evidence.source]}{evidence.source !== "manual" && `, ${Math.round(evidence.confidence * 100)}% sure`}
              {evidence.confidence < REVIEW_BELOW && evidence.raw && `. Printed as "${evidence.raw}"`}</p>
          )}
        </div>
      </div>
    );
  }
  const addable = FIELDS.filter((f) => OPTIONAL.has(f) && row(f) === null);

  return (
    <Card className="gap-0 overflow-visible py-0">
      <form onSubmit={(e) => { e.preventDefault(); if (dirty) save(); }}>
        <div className="flex min-h-13 items-center justify-between gap-3 border-b px-5 py-2.5">
          <h2 className="text-base font-semibold wrap-anywhere">{invoice.invoice_number ? `Invoice ${invoice.invoice_number}` : "No invoice number"}</h2>
          <Status value={invoice.status} />
        </div>
        <div className="flex flex-col gap-6 p-5">
          {toCheck.length > 0 && (
            <Notice tone="warn" className="mb-0">
              <p className="font-medium">{toCheck.length === 1 ? "One thing to check" : `${toCheck.length} things to check`}</p>
              <ul className="mt-0.5 space-y-0.5">
                {toCheck.slice(0, 8).map((i, n) => (
                  <li key={n}>{i.field ? <button type="button" className="cursor-pointer rounded-xs text-left underline decoration-current/40 underline-offset-3 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring" onClick={() => jump(i.field!)}>{i.message}</button> : i.message}</li>
                ))}
                {toCheck.length > 8 && <li>and {toCheck.length - 8} more below</li>}
              </ul>
            </Notice>
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_5.5rem]">{DETAILS.map(row)}</div>

          <section>
            <h3 id="line_items" className="mb-2 scroll-mt-20 font-semibold">Line items</h3>
            {rowIssues.map((i, n) => <Notice key={n} tone="warn" className="mb-2">{i.message}</Notice>)}
            {shownRows.length > 0 ? (
              <div className="relative -mx-1 overflow-x-auto px-1">
                <table className="w-full min-w-120">
                  <thead><tr className="text-left text-xs text-muted-foreground [&>th]:px-1 [&>th]:pb-1.5 [&>th]:font-medium">
                    <th className="w-[46%]">Description</th><th className="text-right">Quantity</th><th className="text-right">Unit price</th><th className="text-right">Amount</th><th className="w-8"><span className="sr-only">Remove</span></th>
                  </tr></thead>
                  <tbody>
                    {shownRows.map((r, i) => (
                      <tr key={i}>
                        {PARTS.map((part) => (
                          <td key={part} className="p-0.5"><Input aria-label={`Line ${i + 1} ${part.replace("_", " ")}`} title={part === "description" ? r[part] : undefined}
                            className={cn("bg-card", part !== "description" && "text-right tabular-nums")} inputMode={part === "description" ? undefined : "decimal"}
                            value={r[part]} onChange={(e) => editRow(i, part, e.target.value)} /></td>
                        ))}
                        <td className="p-0.5"><Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" aria-label={`Remove line ${i + 1}`}
                          onClick={() => { setSaved(""); setRows(shownRows.filter((_, n) => n !== i)); }}><Trash2 /></Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-muted-foreground">No line items were found.</p>}
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setRows([...shownRows, { description: "", quantity: "", unit_price: "", amount: "" }])}><Plus />Add a line</Button>
          </section>

          <section aria-label="Totals" className="ml-auto flex w-full max-w-sm flex-col gap-2 border-t pt-5">
            {FIELDS.filter((f) => AMOUNTS.has(f)).map((f) => f === "total" && addable.length ? [
              <div key="add" className="flex justify-end gap-1">
                {addable.map((a) => <Button type="button" variant="ghost" size="sm" key={a} onClick={() => setEdits((old) => ({ ...old, [a]: "" }))}><Plus />{LABELS[a]}</Button>)}
              </div>, row(f)] : row(f))}
          </section>
          <Problem error={error} />
        </div>
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-b-xl border-t bg-card px-5 py-3">
          <Button size="lg" className="px-4" disabled={!dirty || saving}>Save changes</Button>
          {dirty ? <Button type="button" size="lg" variant="outline" disabled={saving} onClick={() => { setEdits({}); setRows(null); setError(null); }}>Undo</Button>
            : invoice.status === "needs_review" && <Button type="button" size="lg" variant="outline" disabled={saving} onClick={() => run(() => send("POST", `/invoices/${invoice.id}/approve`), "Approved.")}>Approve as it is</Button>}
          <span role="status" className="text-sm text-success">{saved}</span>
        </div>
      </form>
    </Card>
  );
}

function clean(value: string, amount: boolean): string | null {
  let text = value.trim();
  if (amount) {
    text = text.replace(/\s/g, "");
    // Only commas between thousands. "12,50" is sent as it is and refused, never read as 1250.
    if (/^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(text)) text = text.replace(/,/g, "");
  }
  return text || null;
}
