import { add, expect, test } from "./helpers";
import type { Page } from "@playwright/test";

const ask = async (page: Page, q: string) => {
  await page.getByRole("searchbox", { name: "Search" }).fill(q);
  await page.getByRole("button", { name: "Search", exact: true }).click();
};
const hits = (page: Page) => page.getByRole("main").getByRole("listitem");

test("words, numbers and meaning", async ({ page }) => {
  await add(page, "digital.pdf", "gloves.pdf");
  await page.goto("/search");
  await expect(hits(page)).toHaveCount(2);
  await ask(page, "GLV-7");
  await expect(hits(page).first()).toContainText("Halden Safety Ltd");
  await page.getByRole("radio", { name: "Exact words" }).click();
  await ask(page, "copper");
  await expect(hits(page)).toHaveCount(1);
  await expect(hits(page).locator("mark").first()).toHaveText("Copper");
  await ask(page, "hand protection");
  await expect(page.getByText("Nothing found")).toBeVisible();
  await page.getByRole("radio", { name: "Similar meaning" }).click();
  await expect(hits(page).first()).toContainText("GLV-7");
  await hits(page).first().getByRole("link").click();
  await expect(page.getByLabel("Invoice number")).toHaveValue("GLV-7");
});

test("filters", async ({ page }) => {
  await add(page, "digital.pdf", "gloves.pdf", "wrong-total.pdf", "register.csv");
  await page.goto("/search");
  await page.getByRole("button", { name: /^Filters/ }).click();
  const apply = async (fill: () => Promise<unknown>, expected: string[]) => {
    await page.getByRole("button", { name: "Clear" }).click();
    await fill();
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(hits(page)).toHaveCount(expected.length);
    for (const number of expected) await expect(hits(page).filter({ hasText: number })).toHaveCount(1);
  };
  await apply(() => page.getByLabel("Supplier").fill("halden"), ["GLV-7"]);
  await apply(() => page.getByLabel("Total at most").fill("200"), ["CSV-1"]);
  await apply(() => page.getByLabel("Total at least").fill("230"), ["GLV-7", "BAD-1"]);
  await apply(() => page.getByLabel("Status").selectOption("needs_review"), ["BAD-1"]);
  await apply(() => page.getByLabel("File type").selectOption("csv"), ["CSV-1"]);
  await apply(() => page.getByLabel("Currency").fill("gbp"), ["INV-2041", "GLV-7", "BAD-1", "CSV-1"]);
  await apply(() => page.getByLabel("From date").fill("2026-03-15"), []);
  await expect(page.getByText("No invoices match")).toBeVisible();
});

test("results over several pages", async ({ page }) => {
  await add(page, "thirty.pdf");
  await page.goto("/search");
  await expect(page.getByRole("status")).toHaveText("30 invoices, newest first");
  await expect(hits(page)).toHaveCount(25);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(hits(page)).toHaveCount(5);
  await expect(page.getByText("26 to 30 of 30")).toBeVisible();
});

test("a count that was cut off says so", async ({ page }) => {
  await add(page, "long.xlsx");
  await page.goto("/search");
  await ask(page, "northwind");
  await expect(page.getByRole("status")).toHaveText(/^Best \d+ matches$/);
  await page.getByRole("radio", { name: "Exact words" }).click();
  await expect(page.getByRole("status")).toHaveText("620 invoices found");
});

test("a page that belongs to no invoice opens on that page", async ({ page }) => {
  await add(page, "letter.pdf");
  await page.goto("/search");
  await ask(page, "zeppelin");
  await page.getByRole("link", { name: "letter.pdf, page 1" }).click();
  await expect(page.getByRole("region", { name: "Source document" })).toContainText("Page 1 of 3");
});
