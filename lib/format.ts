import type { Field } from "./api";

export const LABELS: Record<Field, string> = {
  invoice_number: "Invoice number", invoice_date: "Invoice date", supplier_name: "Supplier", customer_name: "Customer",
  currency: "Currency", subtotal: "Subtotal", discount: "Discount", shipping: "Shipping", tax: "Tax", total: "Total",
};
export const SOURCES = { rule: "Read by rules", sheet: "From a cell", llm: "Read by Gemini", manual: "Entered by hand" };

/** Formats the decimal string itself, so large amounts are not rounded by floating point. */
export function money(value: string | null | undefined, currency?: string | null): string {
  if (value == null) return "–";
  const [whole, cents] = value.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped}${cents ? `.${cents}` : ""}${currency ? ` ${currency}` : ""}`;
}
export function date(value: string | null | undefined): string {
  if (!value) return "–";
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
export const time = (value: string) =>
  new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export function size(bytes: number): string {
  return bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
}
export function seconds(value: number | null): string {
  if (value == null) return "";
  if (value < 0.1) return "under 0.1 s";
  return value < 60 ? `${value.toFixed(1)} s` : `${Math.floor(value / 60)} min ${Math.round(value % 60)} s`;
}
export const plural = (n: number, word: string) => `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`;
