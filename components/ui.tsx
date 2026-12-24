import type { DocStatus, InvoiceStatus } from "@/lib/api";

const STATUS: Record<DocStatus | InvoiceStatus, [string, string]> = {
  queued: ["Waiting", "idle"],
  processing: ["Processing", "busy"],
  completed: ["Done", "good"],
  valid: ["Valid", "good"],
  approved: ["Approved", "good"],
  needs_review: ["Needs review", "warn"],
  failed: ["Failed", "bad"],
};

export function Status({ value }: { value: DocStatus | InvoiceStatus }) {
  const [label, tone] = STATUS[value];
  return <span className={`status ${tone}`}>{label}</span>;
}

export function Problem({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="notice bad" role="alert">{error instanceof Error ? error.message : "Something went wrong."}</p>;
}

/** Search matches arrive between control characters, so document text is never treated as HTML. */
export function Snippet({ text }: { text: string }) {
  return (
    <p className="snippet">
      {text.split("\x02").map((part, i) => {
        if (i === 0) return part;
        const [match, rest] = part.split("\x03");
        return <span key={i}><mark>{match}</mark>{rest}</span>;
      })}
    </p>
  );
}
