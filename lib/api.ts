import { LABELS } from "./format";

export type DocStatus = "queued" | "processing" | "completed" | "needs_review" | "failed";
export type InvoiceStatus = "valid" | "needs_review" | "approved";

export interface Doc {
  id: string;
  filename: string;
  kind: "pdf" | "image" | "xlsx" | "xls" | "csv";
  size_bytes: number;
  status: DocStatus;
  llm_status: "none" | "pending" | "done" | "skipped" | "failed";
  page_count: number | null;
  pages_done: number;
  error: string | null;
  created_at: string;
  processing_seconds: number | null;
  invoice_count: number;
  review_count: number;
}
export interface DocDetail extends Doc {
  events: { stage: string; message: string; created_at: string }[];
}
export interface Evidence {
  confidence: number;
  source: "rule" | "sheet" | "llm" | "manual";
  page: number | null;
  raw: string;
  bbox: [number, number, number, number] | null;
  options?: string[];
}
export interface LineItem {
  description: string | null;
  quantity: string | null;
  unit_price: string | null;
  amount: string | null;
}
export const FIELDS = [
  "invoice_number", "invoice_date", "supplier_name", "customer_name", "currency",
  "subtotal", "discount", "shipping", "tax", "total",
] as const;
export type Field = (typeof FIELDS)[number];
export type Invoice = Record<Field, string | null> & {
  id: string;
  document_id: string;
  seq: number;
  page_from: number;
  page_to: number;
  status: InvoiceStatus;
  line_items: LineItem[];
  issues: { code: string; severity: "error" | "warning" | "info"; field: string | null; message: string }[];
  evidence: Partial<Record<Field, Evidence>>;
};
export interface PageText {
  page_no: number;
  label: string | null;
  method: "digital" | "ocr" | "sheet" | "failed";
  text: string;
  ocr_confidence: number | null;
  error: string | null;
  first_row: number | null;
}
export interface SearchHit {
  id: string;
  document_id: string;
  seq: number;
  filename: string;
  kind: string;
  page_from: number;
  page_to: number;
  invoice_number: string | null;
  invoice_date: string | null;
  supplier_name: string | null;
  customer_name: string | null;
  currency: string | null;
  total: string | null;
  status: InvoiceStatus;
  snippet: string | null;
  similarity: number | null;
}
export type Brief = Record<string, string | null> & { id: string; seq: number; page: number };
export interface Crosscheck {
  id: string;
  left_id: string;
  right_id: string;
  left_name: string;
  right_name: string;
  created_at: string;
  summary: { match: number; mismatch: number; left_only: number; right_only: number };
  results: {
    status: "match" | "mismatch" | "left_only" | "right_only";
    matched_by?: string;
    left: Brief | null;
    right: Brief | null;
    differences: { field: string; label: string; left: string | null; right: string | null; kind: string; delta?: string }[];
  }[];
}
export interface UploadResult {
  filename: string;
  document_id: string | null;
  status: "queued" | "duplicate" | "rejected";
  message: string | null;
}

export class ApiError extends Error {}

type Invalid = { loc?: (string | number)[]; msg: string; type: string };

/** ["body", "line_items", 1, "amount"] is what the page calls "Line 2 amount". */
function place(loc: (string | number)[]): string {
  const [, field, index, part] = loc;
  if (field === "line_items" && typeof index === "number") return `Line ${index + 1} ${String(part ?? "").replace("_", " ")}`.trim();
  const name = LABELS[field as Field] ?? String(field ?? "Request").replace("_", " ");
  return name[0].toUpperCase() + name.slice(1);
}
function reason({ type, msg }: Invalid): string {
  if (type.startsWith("decimal_max_places")) return "this has too many decimal places.";
  if (type.startsWith("decimal")) return "this is not a number. Write it like 1234.50.";
  if (type.startsWith("date")) return "this is not a date.";
  if (type === "string_pattern_mismatch") return "use three letters, such as EUR.";
  return msg.replace(/^Value error, /, "").replace(/\.?$/, ".");
}
function message(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((d) => `${place(d.loc ?? [])}: ${reason(d)}`).join(" ");
  return `Something went wrong (${status}).`;
}

/** The session has ended: log in again and come back. */
function expired(status: number, path: string) {
  if (status !== 401 || path === "/auth/login" || path === "/auth/signup") return;
  location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, init);
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  expired(response.status, path);
  if (!response.ok) throw new ApiError(message(body, response.status));
  return body as T;
}
export const get = <T,>(path: string) => api<T>(path);
export const send = <T,>(method: string, path: string, body?: unknown) =>
  api<T>(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/**
 * On hosts that limit uploads the files go straight to the backend, with a ticket that allows only that.
 * fetch has no upload progress, XMLHttpRequest does.
 */
export async function upload(files: File[], onProgress: (part: number) => void): Promise<UploadResult[]> {
  const direct = await send<{ url: string | null; ticket: string | null }>("POST", "/documents/ticket");
  return new Promise((resolve, reject) => {
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    const request = new XMLHttpRequest();
    request.open("POST", direct.url ?? "/api/documents");
    if (direct.url) request.setRequestHeader("authorization", `Bearer ${direct.ticket}`);
    request.responseType = "json";
    request.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    request.onload = () => {
      if (!direct.url) expired(request.status, "/documents");
      if (request.status < 300) resolve(request.response);
      else reject(new ApiError(message(request.response, request.status)));
    };
    request.onerror = () => reject(new ApiError("The upload was interrupted. Check that the app is running."));
    request.send(form);
  });
}
