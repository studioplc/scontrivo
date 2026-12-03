import { expect, test, type Page } from "@playwright/test";

// Demo test account created by `pnpm db:seed:demo` (local/staging only).
const EMAIL = process.env.E2E_EMAIL ?? "owner@demo.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "DemoPassword-2026";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/dashboard/);
}

test("unauthenticated visitors are sent to login", async ({ page }) => {
  await page.goto("/expenses");
  await expect(page).toHaveURL(/\/login\?next=%2Fexpenses/);
});

test("documents are never public", async ({ request }) => {
  const r = await request.get("/api/documents/00000000-0000-0000-0000-000000000000/file", { maxRedirects: 0 });
  expect([401, 404]).toContain(r.status());
});

test("sign in, dashboard, expenses, expense detail", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Good (morning|afternoon|evening)/);
  await page.goto("/expenses");
  await expect(page.getByRole("heading", { name: "All Expenses" })).toBeVisible();
  const first = page.locator('a[href^="/expenses/0"]').first();
  await first.click();
  await expect(page).toHaveURL(/\/expenses\/[0-9a-f-]{36}/);
  await expect(page.getByText(/EXP-\d{6}/).first()).toBeVisible();
});

test("main sections render without errors", async ({ page }) => {
  await signIn(page);
  for (const path of ["/inbox", "/receipts", "/reports", "/analytics", "/suppliers", "/settings", "/capture"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBeLessThan(400);
    await expect(page.locator("body")).not.toContainText("Application error");
  }
});
