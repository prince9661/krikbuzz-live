import { test, expect } from "@playwright/test";

test("mobile fan flow: signup, watch live feed, predict, chat, ask", async ({ page }) => {
  const uniqueEmail = `e2e_${Date.now()}@krikbuzz.live`;

  // 1. Visit home -> signup
  await page.goto("/");
  await expect(page.getByText("Krikbuzz Live")).toBeVisible();
  await page.getByRole("link", { name: "Sign up" }).click();

  await page.getByLabel("Display name").fill("Mobile Fan");
  await page.getByLabel("Email").fill(uniqueEmail);
  await page.getByLabel(/Password/i).fill("Password123!");
  await page.getByRole("button", { name: "Create account" }).click();

  // 2. Watch live match feed on /matches/demo
  await expect(page).toHaveURL(/\/matches\/demo/);
  await expect(page.getByText("Live", { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel("Live scoreboard")).toBeVisible();
  await expect(page.getByLabel("Ball by ball commentary")).toBeVisible({ timeout: 10_000 });

  // 3. Predict an over (Over 20 is guaranteed open early in a fresh cycle)
  await page.getByRole("tab", { name: "Predict" }).click();
  await page.getByRole("button", { name: /6 – 10 runs/i }).click();
  await expect(page.getByText(/Locked in/i)).toBeVisible({ timeout: 5_000 });

  // 4. Send a chat message
  await page.getByRole("tab", { name: "Chat" }).click();
  await page.getByRole("textbox", { name: "Chat message" }).fill("What a great match!");
  await page.getByRole("button", { name: "Send chat message" }).click();
  await expect(page.getByText("What a great match!")).toBeVisible({ timeout: 5_000 });

  // 5. Ask AI a question
  await page.getByRole("tab", { name: "Ask AI" }).click();
  await page.getByLabel("Ask a question about the match").fill("What is the current score?");
  await page.getByRole("button", { name: "Ask question" }).click();
  await expect(page.getByText(/Q: What is the current score\?/i)).toBeVisible({ timeout: 5_000 });
});
