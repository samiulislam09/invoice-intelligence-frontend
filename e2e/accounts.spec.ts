import { test as plain } from "@playwright/test";
import { add, expect, newEmail, PASSWORD, test } from "./helpers";

plain("sign up, log out, log in again", async ({ page, context }) => {
  const email = newEmail();
  await page.goto("/search");
  await expect(page).toHaveURL(/\/login\?next=%2Fsearch$/);
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/search$/); // back where the visitor wanted to go
  await expect(page.getByText(email)).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === "docintel_session");
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email address").fill(email.toUpperCase());
  await page.getByLabel("Password", { exact: true }).fill("not the password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Wrong email address or password." })).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
});

plain("sign-up explains what is wrong", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Email address").fill(newEmail());
  await page.getByLabel("Password", { exact: true }).fill("password1");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByText("This password is too easy to guess.")).toBeVisible();
});

plain("a link in the login address can't lead to another site", async ({ page }) => {
  await page.goto("/signup?next=//example.org/x");
  await page.getByLabel("Email address").fill(newEmail());
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
  expect(new URL(page.url()).hostname).toBe("127.0.0.1");
});

test("another account sees nothing of mine", async ({ page, browser }) => {
  const [id] = await add(page, "digital.pdf");
  const other = await (await browser.newContext()).newPage();
  await other.request.post("/api/auth/signup", { data: { email: newEmail(), password: PASSWORD } });
  await other.goto("/");
  await expect(other.getByText("No documents yet")).toBeVisible();
  await other.goto(`/documents/${id}`);
  await expect(other.getByText("Document not found.")).toBeVisible();
  await other.goto("/search");
  await expect(other.getByRole("status")).toHaveText("0 invoices, newest first");
  await other.context().close();
});

test("an ended session leads to the login page and back", async ({ page }) => {
  await page.goto("/compare");
  await page.request.post("/api/auth/logout");
  await page.context().addCookies([{ name: "docintel_session", value: "expired", url: page.url() }]);
  await page.reload();
  await expect(page).toHaveURL(/\/login\?next=%2Fcompare$/);
});
