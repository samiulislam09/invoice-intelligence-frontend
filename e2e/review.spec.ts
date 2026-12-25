import { add, expect, json, test } from "./helpers";

test("a clear invoice is valid and its values are marked on the page", async ({ page }) => {
  const [id] = await add(page, "digital.pdf");
  await page.goto(`/documents/${id}`);
  await expect(page.getByLabel("Invoice number")).toHaveValue("INV-2041");
  await expect(page.getByLabel("Invoice date")).toHaveValue("2026-03-14");
  await expect(page.getByLabel("Supplier")).toHaveValue("Northwind Supplies Ltd");
  await expect(page.getByLabel("Total", { exact: true })).toHaveValue("220.00");
  await expect(page.getByLabel("Line 2 amount")).toHaveValue("30.00");
  const source = page.getByRole("region", { name: "Source document" });
  await expect.poll(() => source.locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(300);
  await page.getByLabel("Total", { exact: true }).focus();
  await expect(source.locator("span.outline-amber-600")).toBeVisible();
  await source.getByRole("radio", { name: "Text" }).click();
  await expect(source).toContainText("Bill To:");
});

test("a wrong total is explained, corrected and checked again", async ({ page }) => {
  const [id] = await add(page, "wrong-total.pdf");
  await page.goto(`/documents/${id}`);
  await page.getByRole("button", { name: /add up to 220.00, but the total is 230.00/ }).click();
  await expect(page.getByLabel("Total", { exact: true })).toBeFocused();
  await page.getByLabel("Total", { exact: true }).fill("220");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved and checked again.")).toBeVisible();
  await expect(page.locator("form").getByText("Valid", { exact: true })).toBeVisible();
  await expect(page.getByText("Entered by hand")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Total", { exact: true })).toHaveValue("220.00");
  await page.getByText("Processing history").click();
  await expect(page.getByText("Corrected by hand: total.")).toBeVisible();
});

test("amounts with a comma are never changed in silence", async ({ page }) => {
  const [id] = await add(page, "digital.pdf");
  await page.goto(`/documents/${id}`);
  const total = page.getByLabel("Total", { exact: true });
  await total.fill("12,50");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Total" })).toBeVisible();
  expect((await json(page, `/documents/${id}/result`)).invoices[0].total).toBe("220.00");
  await total.fill("1,220.00");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(total).toHaveValue("1220.00");
});

test("a wrong entry is explained in plain words", async ({ page }) => {
  const [id] = await add(page, "digital.pdf");
  await page.goto(`/documents/${id}`);
  await page.getByLabel("Currency").fill("EU");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Currency: use three letters, such as EUR." })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByLabel("Line 2 amount").fill("abc");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Line 2 amount: this is not a number." })).toBeVisible();
});

test("a missing value stays empty, and the invoice can be approved as it is", async ({ page }) => {
  const [id] = await add(page, "no-number.pdf");
  await page.goto(`/documents/${id}`);
  await expect(page.getByRole("button", { name: "Invoice number was not found." })).toBeVisible();
  await expect(page.getByLabel("Invoice number")).toHaveValue("");
  await page.getByRole("button", { name: "Approve as it is" }).click();
  await expect(page.locator("form").getByText("Approved", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 }).locator("..").getByText("Done")).toBeVisible();
});

test("an unclear date is asked, not guessed", async ({ page }) => {
  const [id] = await add(page, "two-dates.pdf");
  await page.goto(`/documents/${id}`);
  await expect(page.getByLabel("Invoice date")).toHaveValue("");
  await page.getByRole("button", { name: "3 Apr 2026" }).click();
  await expect(page.getByLabel("Invoice date")).toHaveValue("2026-04-03");
  await expect(page.locator("form").getByText("Valid", { exact: true })).toBeVisible();
});

test("line items can be added and removed", async ({ page }) => {
  const [id] = await add(page, "digital.pdf");
  await page.goto(`/documents/${id}`);
  await page.getByRole("button", { name: "Remove line 3" }).click();
  await page.getByRole("button", { name: "Add a line" }).click();
  await page.getByLabel("Line 3 description").fill("Wooden box");
  await page.getByLabel("Line 3 quantity").fill("9");
  await page.getByLabel("Line 3 unit price").fill("5");
  await page.getByLabel("Line 3 amount").fill("45");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved and checked again.")).toBeVisible();
  await expect(page.getByLabel("Line 3 description")).toHaveValue("Wooden box");
  await expect(page.locator("form").getByText("Valid", { exact: true })).toBeVisible();
});

test("a duplicate is flagged until the other copy is gone", async ({ page }) => {
  const [first, second] = await add(page, "digital.pdf", "resent.pdf");
  await page.goto(`/documents/${second}`);
  await expect(page.getByRole("button", { name: /same invoice number and supplier are in digital.pdf/ })).toBeVisible();
  await page.request.delete(`/api/documents/${first}`);
  await page.reload();
  await expect(page.locator("form").getByText("Valid", { exact: true })).toBeVisible();
});

test("a possible duplicate is flagged until the other copy is gone", async ({ page }) => {
  const [first, second] = await add(page, "digital.pdf", "renumbered.pdf");
  await page.goto(`/documents/${second}`);
  await expect(page.getByText("Same supplier, date and total as INV-2041 in digital.pdf.")).toBeVisible();
  await page.request.delete(`/api/documents/${first}`);
  await page.reload();
  await expect(page.locator("form").getByText("Valid", { exact: true })).toBeVisible();
});

test("reprocessing one of two copies leaves one of them flagged", async ({ page }) => {
  const [first, second] = await add(page, "digital.pdf", "resent.pdf");
  await page.request.post(`/api/documents/${first}/reprocess`);
  const states = async () => (await Promise.all([first, second].map(async (id) => (await json(page, `/documents/${id}`)).status))).sort();
  await expect.poll(states, { timeout: 20_000 }).toEqual(["completed", "needs_review"]);
});

test("moving through many invoices", async ({ page }) => {
  const [id] = await add(page, "thirty.pdf");
  await page.goto(`/documents/${id}?invoice=30`);
  const source = page.getByRole("region", { name: "Source document" });
  await expect(page.getByLabel("Invoice number")).toHaveValue("MANY-30");
  await expect(source).toContainText("Page 30 of 30");
  await page.getByRole("button", { name: "Previous invoice" }).click();
  await expect(page.getByLabel("Invoice number")).toHaveValue("MANY-29");
  await page.getByLabel("Invoice", { exact: true }).fill("3");
  await expect(page.getByLabel("Invoice number")).toHaveValue("MANY-3");
  await expect(source).toContainText("Page 3 of 30");
});

test("an invoice number beyond the last one shows the last one", async ({ page }) => {
  const [id] = await add(page, "thirty.pdf");
  await page.goto(`/documents/${id}?invoice=999`);
  await expect(page.getByLabel("Invoice number")).toHaveValue("MANY-30");
  await page.goto(`/documents/${id}?invoice=abc`);
  await expect(page.getByLabel("Invoice number")).toHaveValue("MANY-1");
});

test("a spreadsheet shows the cell of each value, also in later parts", async ({ page }) => {
  const [id] = await add(page, "long.xlsx");
  await page.goto(`/documents/${id}?invoice=600`);
  const source = page.getByRole("region", { name: "Source document" });
  await expect(source).toContainText("Register, part 2 of 2");
  const row = source.getByRole("row").filter({ hasText: "L-600" });
  await expect(row.getByRole("rowheader")).toHaveText("601");
  await expect(row).toBeInViewport();
  await page.getByLabel("Total", { exact: true }).focus();
  await expect(source.locator("td.outline-amber-600")).toHaveText("6600");
});

test("reviewing only what needs review, past the first hundred", async ({ page }) => {
  const [id] = await add(page, "long.xlsx");
  await page.goto(`/documents/${id}`);
  await page.getByLabel(/Only those that need review \(105\)/).check();
  await expect(page.getByText("of 105", { exact: true })).toBeVisible();
  await page.getByLabel("Invoice", { exact: true }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("105");
  await expect(page.getByLabel("Invoice number")).toHaveValue("L-105");
  for (const next of ["L-104", "L-103", "L-102", "L-101", "L-100"]) {
    await page.getByRole("button", { name: "Approve as it is" }).click();
    await expect(page.getByLabel("Invoice number")).toHaveValue(next);
  }
  await expect(page.getByLabel(/Only those that need review \(100\)/)).toBeVisible();
});

test("a document without an invoice says so", async ({ page }) => {
  const r = await page.request.post("/api/documents", { multipart: { files: { name: "list.csv", mimeType: "text/csv", buffer: Buffer.from("SKU,Stock\nA,5\nB,7\n") } } });
  const [{ document_id: id }] = await r.json();
  await expect.poll(async () => (await json(page, `/documents/${id}`)).status, { timeout: 20_000 }).toBe("needs_review");
  await page.goto(`/documents/${id}`);
  await expect(page.getByText("No invoice was found in this document.")).toBeVisible();
});
