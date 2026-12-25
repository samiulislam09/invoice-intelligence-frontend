import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test as base, type Page } from "@playwright/test";

export const file = (name: string) => path.join(process.env.E2E_FILES!, name);
export const PASSWORD = "seven green lamps";
let count = 0;
export const newEmail = () => `user-${process.pid}-${Date.now()}-${count++}@example.com`;

/** Every test has its own account, so tests can run side by side. A script error on any page fails the test. */
export const test = base.extend<{ email: string }>({
  email: async ({}, use) => use(newEmail()),
  page: async ({ page, email }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const r = await page.request.post("/api/auth/signup", { data: { email, password: PASSWORD } });
    expect(r.status()).toBe(201);
    await use(page);
    expect(errors).toEqual([]);
  },
});
export { expect };

/** Upload through the API and wait for the result. Returns the document ids in the same order. */
export async function add(page: Page, ...names: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const name of names) {
    // One after the other, so that it is certain which copy counts as the duplicate.
    const r = await page.request.post("/api/documents", { multipart: { files: { name, mimeType: "application/octet-stream", buffer: readFileSync(file(name)) } } });
    const [result] = await r.json();
    expect(result.status, `${name}: ${result.message}`).toBe("queued");
    await finished(page, result.document_id);
    ids.push(result.document_id);
  }
  return ids;
}
export async function finished(page: Page, id: string) {
  await expect.poll(async () => (await (await page.request.get(`/api/documents/${id}`)).json()).status, { timeout: 30_000 })
    .toMatch(/completed|needs_review|failed/);
}
export const json = async (page: Page, url: string) => (await page.request.get(`/api${url}`)).json();
