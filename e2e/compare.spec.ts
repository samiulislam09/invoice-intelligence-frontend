import { add, expect, test } from "./helpers";
import type { Page } from "@playwright/test";

async function compare(page: Page, left: string, right: string) {
  await page.goto("/compare");
  await page.getByRole("button", { name: new RegExp(`^${left}`) }).first().click();
  await page.getByRole("button", { name: new RegExp(`^${right}`) }).first().click();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
}

test("PDF against Excel", async ({ page }) => {
  await add(page, "three.pdf", "three.xlsx");
  await compare(page, "three.pdf", "three.xlsx");
  await expect(page.getByRole("heading", { name: "3 invoices to look at" })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "CMP-2" });
  await expect(row.getByRole("cell")).toHaveText([/CMP-2/, "Total", "220.00", "225.00", "5.00"]);
  await page.getByRole("radio", { name: /^Only in first/ }).click();
  await expect(page.getByRole("table")).toContainText("CMP-3");
  await page.getByRole("radio", { name: /^Only in second/ }).click();
  await expect(page.getByRole("table")).toContainText("CMP-4");
  await page.getByRole("radio", { name: /^Matching/ }).click();
  await page.getByRole("link", { name: "CMP-1" }).click();
  await expect(page.getByLabel("Invoice number")).toHaveValue("CMP-1");
});

test("PDF against PDF, and earlier checks", async ({ page }) => {
  await add(page, "digital.pdf", "resent.pdf");
  await compare(page, "digital.pdf", "resent.pdf");
  await expect(page.getByRole("heading", { name: "Everything matches" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /digital.pdf and resent.pdf.*1 matching/ }).click();
  await expect(page.getByRole("heading", { name: "Everything matches" })).toBeVisible();
});

test("only documents that were read can be chosen", async ({ page }) => {
  await add(page, "digital.pdf");
  const asked: string[] = [];
  page.on("request", (r) => r.url().includes("/api/documents?") && asked.push(r.url()));
  await page.goto("/compare");
  await expect(page.getByRole("button", { name: /^digital.pdf/ })).toHaveCount(2);
  expect(asked.every((u) => u.includes("status=completed") && u.includes("status=needs_review"))).toBe(true);
  await page.getByRole("button", { name: /^digital.pdf/ }).first().click();
  await expect(page.getByText("No processed document found.")).toBeVisible(); // not with itself
});
