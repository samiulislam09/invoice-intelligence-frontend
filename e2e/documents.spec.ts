import { add, expect, file, finished, json, test } from "./helpers";

const GOOD = ["digital.pdf", "scan.pdf", "photo.jpg", "photo.png", "photo.tiff", "register.xlsx", "register.xls", "register.csv"];

test("every format is uploaded and read", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("No documents yet")).toBeVisible();
  await page.locator("#files").setInputFiles(GOOD.map(file));
  await expect(page.getByText("8 files added.")).toBeVisible();
  const row = (name: string) => page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });
  for (const name of GOOD) await expect(row(name)).toContainText(/Done|Needs review/, { timeout: 30_000 });
  await expect(row("register.xlsx").getByRole("cell").nth(2)).toHaveText("3");
  const { invoices } = await json(page, "/invoices?limit=50");
  expect(invoices.map((i: { invoice_number: string }) => i.invoice_number).sort()).toEqual(
    ["CSV-1", "INV-2041", "JPG-12", "OLD-1", "PNG-13", "SCN-11", "TIF-14", "XL-1", "XL-2", "XL-3"]);
});

test("unreadable files are refused with a reason, the rest goes on", async ({ page }) => {
  await page.goto("/");
  await page.locator("#files").setInputFiles(["corrupt.pdf", "empty.pdf", "notes.pdf", "digital.pdf"].map(file));
  await expect(page.getByText("1 file added.").or(page.getByText("2 files added."))).toBeVisible();
  await expect(page.getByText(/^empty\.pdf: /)).toBeVisible();
  await expect(page.getByText(/^notes\.pdf: /)).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "digital.pdf" })).toContainText("Done", { timeout: 20_000 });
  await expect(page.getByText(/corrupted|can't be opened/).first()).toBeVisible();
});

test("the same file is not taken twice", async ({ page }) => {
  const [id] = await add(page, "digital.pdf");
  await page.goto("/");
  await page.locator("#files").setInputFiles(file("digital.pdf"));
  await expect(page.getByText("This file was already uploaded as digital.pdf.")).toBeVisible();
  await page.getByRole("link", { name: "Open it" }).click();
  await expect(page).toHaveURL(new RegExp(id));
});

test("the status tabs count and list the same documents", async ({ page }) => {
  await add(page, "digital.pdf", "wrong-total.pdf");
  const states = [["Done", "digital.pdf"], ["Needs review", "wrong-total.pdf"]];
  await page.goto("/");
  await expect(page.getByRole("radio", { name: /^All/ })).toHaveText("All2");
  for (const [tab, name] of states) {
    await expect(page.getByRole("radio", { name: new RegExp(`^${tab}`) })).toHaveText(`${tab}1`);
    await page.getByRole("radio", { name: new RegExp(`^${tab}`) }).click();
    await expect(page.locator("tbody").getByRole("link")).toHaveText([name]);
  }
  await page.getByRole("radio", { name: /^All/ }).click();
  await page.getByLabel("Find by file name").fill("WRONG");
  await expect(page.locator("tbody").getByRole("link")).toHaveText(["wrong-total.pdf"]);
  await page.getByLabel("Find by file name").fill("nothing like this");
  await expect(page.getByText("No documents match")).toBeVisible();
});

test("a waiting document is counted and listed under Processing", async ({ page }) => {
  // The workers are too fast to catch a document in the queue, so the answer of the API is changed on its way.
  await add(page, "digital.pdf");
  const asked: string[] = [];
  await page.route("**/api/stats", async (route) => {
    const body = await (await route.fetch()).json();
    await route.fulfill({ json: { ...body, documents: { queued: 1 } } });
  });
  page.on("request", (r) => r.url().includes("/api/documents?") && asked.push(r.url()));
  await page.goto("/");
  await expect(page.getByRole("radio", { name: /^Processing/ })).toHaveText("Processing1");
  await page.getByRole("radio", { name: /^Processing/ }).click();
  await expect.poll(() => asked.some((u) => u.includes("status=queued") && u.includes("status=processing"))).toBe(true);
});

test("reprocess and delete", async ({ page }) => {
  const [id] = await add(page, "digital.pdf");
  await page.goto(`/documents/${id}`);
  await page.getByRole("button", { name: "Reprocess" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reprocess" }).click();
  await finished(page, id);
  await expect(page.getByRole("heading", { name: "Invoice INV-2041" })).toBeVisible();
  await page.getByText("Processing history").click();
  await expect(page.getByText("Processing started again.")).toBeVisible();

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
  expect((await page.request.get(`/api/documents/${id}`)).status()).toBe(404);
});

test("the original and the complete JSON can be downloaded", async ({ page }) => {
  const [id] = await add(page, "long.xlsx");
  await page.goto(`/documents/${id}`);
  const [original] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Original" }).click()]);
  expect(original.suggestedFilename()).toBe("long.xlsx");
  const href = await page.getByRole("link", { name: "JSON" }).getAttribute("href");
  const body = await (await page.request.get(href!)).json();
  expect(body.invoices).toHaveLength(620);
  expect(body.invoices[619].invoice_number).toBe("L-620");
});

test("a document that doesn't exist", async ({ page }) => {
  await page.goto("/documents/00000000-0000-0000-0000-000000000000");
  await expect(page.getByText("Document not found.")).toBeVisible();
});

test("the pages fit on a phone", async ({ page }) => {
  const [id] = await add(page, "digital.pdf");
  await page.setViewportSize({ width: 375, height: 740 });
  for (const url of ["/", `/documents/${id}`, "/search", "/compare", "/login"]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    const tooWide = await page.evaluate(() => (document.documentElement.scrollWidth <= innerWidth ? [] : [...document.querySelectorAll("main *")]
      .filter((e) => e.getBoundingClientRect().right > innerWidth).map((e) => `${e.tagName} ${e.className}`).slice(0, 12)));
    expect(tooWide, url).toEqual([]);
  }
});
