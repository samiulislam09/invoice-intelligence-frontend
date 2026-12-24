import { Check, CircleAlert, CircleCheck, Clock, FileImage, FileSpreadsheet, FileText, Info, LoaderCircle, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Doc, DocStatus, InvoiceStatus } from "@/lib/api";
import { cn } from "@/lib/utils";

const TONES = {
  idle: "bg-muted text-muted-foreground",
  busy: "bg-accent text-accent-foreground",
  good: "bg-success-soft text-success",
  warn: "bg-warning-soft text-warning",
  bad: "bg-danger-soft text-destructive",
};
type Tone = keyof typeof TONES;

const STATUS: Record<DocStatus | InvoiceStatus, [string, Tone, LucideIcon]> = {
  queued: ["Waiting", "idle", Clock],
  processing: ["Processing", "busy", LoaderCircle],
  completed: ["Done", "good", Check],
  valid: ["Valid", "good", Check],
  approved: ["Approved", "good", Check],
  needs_review: ["Needs review", "warn", TriangleAlert],
  failed: ["Failed", "bad", X],
};

export function Status({ value }: { value: DocStatus | InvoiceStatus }) {
  const [label, tone, Icon] = STATUS[value];
  return <Badge className={cn("h-6 px-2.5", TONES[tone])}><Icon className={value === "processing" ? "animate-spin" : ""} aria-hidden />{label}</Badge>;
}

const NOTICE_ICONS: Record<Tone, LucideIcon> = { idle: Info, busy: LoaderCircle, good: CircleCheck, warn: TriangleAlert, bad: CircleAlert };

export function Notice({ tone = "idle", role, className, children }: { tone?: Tone; role?: string; className?: string; children: React.ReactNode }) {
  const Icon = NOTICE_ICONS[tone];
  return (
    <Alert role={role} className={cn("mb-4 border-transparent px-3.5 py-2.5", TONES[tone], className)}>
      <Icon className={tone === "busy" ? "animate-spin" : ""} aria-hidden />
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </Alert>
  );
}

export function Problem({ error }: { error: unknown }) {
  if (!error) return null;
  return <Notice tone="bad" role="alert">{error instanceof Error ? error.message : "Something went wrong."}</Notice>;
}

export function Title({ children, lead }: { children: React.ReactNode; lead?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{children}</h1>
      {lead && <p className="mt-1 max-w-[70ch] text-muted-foreground">{lead}</p>}
    </div>
  );
}

export function Nothing({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <Empty className="py-14">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="size-10"><Icon className="size-5" aria-hidden /></EmptyMedia>
        <EmptyTitle className="text-base">{title}</EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
    </Empty>
  );
}

/** One choice out of a few, like tabs, for filters and views. */
export function Choice<T extends string>({ label, value, options, onChange, className }: {
  label: string; value: T; options: readonly (readonly [T, string, number?])[]; onChange: (value: T) => void; className?: string;
}) {
  return (
    <ToggleGroup type="single" aria-label={label} value={value || "all"} onValueChange={(v) => v && onChange((v === "all" ? "" : v) as T)}
      spacing={1} className={cn("max-w-full flex-wrap rounded-lg bg-muted p-1", className)}>
      {options.map(([v, text, count]) => (
        <ToggleGroupItem key={v} value={v || "all"} className="h-7 rounded-md px-2.5 text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs">
          {text}{count !== undefined && <span className="font-normal text-muted-foreground tabular-nums">{count.toLocaleString("en")}</span>}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function Pager({ offset, size, total, onChange }: { offset: number; size: number; total: number; onChange: (offset: number) => void }) {
  if (total <= size) return null;
  return (
    <nav aria-label="Pages of results" className="mt-4 flex items-center justify-between gap-4 text-sm text-muted-foreground">
      <span className="tabular-nums">{offset + 1} to {Math.min(offset + size, total)} of {total.toLocaleString("en")}</span>
      <span className="flex gap-2">
        <Button variant="outline" disabled={!offset} onClick={() => onChange(offset - size)}>Previous</Button>
        <Button variant="outline" disabled={offset + size >= total} onClick={() => onChange(offset + size)}>Next</Button>
      </span>
    </nav>
  );
}

export function FileIcon({ kind }: { kind: Doc["kind"] }) {
  const Icon = kind === "pdf" ? FileText : kind === "image" ? FileImage : FileSpreadsheet;
  return <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-4.5" aria-hidden /></span>;
}

/** Search matches arrive between control characters, so document text is never treated as HTML. */
export function Snippet({ text }: { text: string }) {
  return (
    <p className="mt-1 line-clamp-2 max-w-[80ch] text-sm text-muted-foreground">
      {text.split("\x02").map((part, i) => {
        if (i === 0) return part;
        const [match, rest] = part.split("\x03");
        return <span key={i}><mark className="rounded-xs bg-amber-200 px-0.5 text-foreground">{match}</mark>{rest}</span>;
      })}
    </p>
  );
}
