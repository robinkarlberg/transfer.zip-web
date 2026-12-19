import { authFile, seeded } from "./support/db"
import { expect, field, test } from "./support/test"

test.use({ storageState: authFile("owner") })

const saved = (page, url) => page.waitForResponse(response => response.url().includes(url) && response.request().method() !== "GET")

test.describe("an emailed transfer in the dashboard", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/app/sent/${seeded().transfers.emailed.id}`)
  })

  test("appears in the sent list and opens with its totals", async ({ page }) => {
    await page.goto("/app/sent")
    await page.getByRole("link", { name: "Seeded campaign files" }).click()
    await expect(page.getByRole("heading", { name: "Seeded campaign files" })).toBeVisible()
    await expect(field(page, "Downloads")).toContainText("1")
    await expect(field(page, "Views")).toContainText("2")
    await expect(field(page, "Sent to")).toContainText("3 people")
    await expect(page.getByRole("listitem").filter({ hasText: "Campaign film.mp4" })).toContainText("2 GB")
  })

  test("shows per recipient who viewed, who downloaded and who was reminded", async ({ page }) => {
    await page.getByRole("button", { name: "3 people" }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByRole("heading", { name: "Recipients" })).toBeVisible()
    await expect(dialog.getByText("2 of 3 viewed · 1 downloaded")).toBeVisible()
    const row = email => dialog.getByRole("listitem").filter({ hasText: email })

    // Downloaded: nothing left to remind about
    await expect(row("alex@studio.test")).not.toContainText("Not downloaded")
    await expect(row("alex@studio.test").getByRole("button", { name: /Send reminder/ })).toHaveCount(0)
    // Viewed, reminded two hours ago: the reminder is on cooldown
    await expect(row("emma@agency.test")).toContainText("Not downloaded")
    await expect(row("emma@agency.test")).not.toContainText("Not viewed")
    await expect(row("emma@agency.test")).toContainText("Last reminder sent")
    await expect(row("emma@agency.test").getByRole("button", { name: "Send reminder to emma@agency.test" })).toBeDisabled()
    // Never opened: can be reminded. Not clicked here, a click queues a real email.
    await expect(row("john@brand.test")).toContainText("Not viewed")
    await expect(row("john@brand.test").getByRole("button", { name: "Send reminder to john@brand.test" })).toBeEnabled()
  })

})

test.describe("editing a transfer", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/app/sent/${seeded().transfers.editable.id}`)
  })

  test("saves a new title and message", async ({ page }) => {
    const heading = page.getByRole("heading", { level: 2 }).first()
    await heading.getByRole("button").click()
    await page.locator("input.rounded-xl").fill("Renamed draft")
    await Promise.all([saved(page, "/api/transfer/"), page.locator("input.rounded-xl").locator("xpath=following-sibling::div").getByRole("button").first().click()])
    await expect(page.getByRole("heading", { name: "Renamed draft" })).toBeVisible()

    await page.getByRole("button", { name: "Edit" }).click()
    await page.getByPlaceholder("Add a message for the recipients").fill("Updated message from the browser test.")
    await Promise.all([saved(page, "/api/transfer/"), page.getByRole("button", { name: "Save" }).click()])

    await page.reload()
    await expect(page.getByRole("heading", { name: "Renamed draft" })).toBeVisible()
    await expect(page.getByText("Updated message from the browser test.")).toBeVisible()
  })

  test("moves the expiry date", async ({ page }) => {
    const inTenDays = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
    await field(page, "Expires").getByRole("button").click()
    await page.getByLabel("Expiry date").fill(inTenDays.toISOString().slice(0, 10))
    await Promise.all([saved(page, "/api/transfer/"), page.getByRole("button", { name: "Save" }).click()])
    await expect(page.getByText("Expiration Changed")).toBeVisible()
    await page.reload()
    await expect(field(page, "Expires")).toContainText(/in (9|10)d/)
  })
})

test.describe("account settings", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/app/settings")
  })

  test("a notification setting survives a reload, in both directions", async ({ page }) => {
    const box = page.getByRole("checkbox", { name: "User Downloaded your Files" })
    await expect(box).not.toBeChecked()
    await Promise.all([saved(page, "/api/user/settings"), box.click()])
    await page.reload()
    await expect(box).toBeChecked()
    await Promise.all([saved(page, "/api/user/settings"), box.click()])
    await page.reload()
    await expect(box).not.toBeChecked()
  })

  test("automatic extension is on unless the sender turns it off", async ({ page }) => {
    const box = page.getByRole("checkbox", { name: /Automatically extend emailed transfers/ })
    await expect(box, "Extension should default to on. If the code is right, the dev server is still running an older database schema and needs a restart.").toBeChecked()
    await Promise.all([saved(page, "/api/user/settings"), box.click()])
    await page.reload()
    await expect(box).not.toBeChecked()
    await Promise.all([saved(page, "/api/user/settings"), box.click()])
  })

  test("switching language translates the dashboard and switches back", async ({ page }) => {
    await page.getByRole("combobox", { name: "Language" }).click()
    await page.getByRole("option", { name: "Svenska" }).click()
    await expect(page.getByRole("heading", { name: "Konto" })).toBeVisible()
    await expect(page.getByRole("link", { name: "Skickat" })).toBeVisible()

    await page.getByRole("combobox", { name: "Språk" }).click()
    await page.getByRole("option", { name: "English" }).click()
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible()
  })

  test("shows the plan and storage of the account", async ({ page }) => {
    await expect(page.getByText("owner@e2e.transfer.test")).toBeVisible()
    await expect(page.getByText("Pro", { exact: true })).toBeVisible()
    await expect(page.getByText("Active", { exact: true })).toBeVisible()
    await expect(page.getByText("/ 1 TB")).toBeVisible()
  })
})

test("every item in the navigation bar opens its page", async ({ page }) => {
  await page.goto("/app/sent")
  const pages = [
    ["Received", /\/app\/received$/, "Received"], ["Requests", /\/app\/requests$/, "Requests"],
    ["Branding", /\/app\/branding$/, "Branding"], ["Account", /\/app\/settings$/, "Account"], ["Sent", /\/app\/sent$/, "Sent"],
  ]
  for (const [link, url, heading] of pages) {
    await page.getByRole("link", { name: link, exact: true }).click()
    await expect(page).toHaveURL(url)
    await expect(page.getByRole("heading", { name: heading, exact: true }).first()).toBeVisible()
  }
  await page.getByRole("link", { name: "Transfer", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Let's send some files." })).toBeVisible()
})

test.describe("signing out", () => {
  test.use({ storageState: authFile("leaver") })

  test("ends the session, so the dashboard asks to sign in again", async ({ page }) => {
    await page.goto("/app/settings")
    await page.getByRole("button", { name: "Log out of my account" }).click()
    await expect(page).toHaveURL(/localhost:3000\/$/)
    await page.goto("/app/sent")
    await expect(page).toHaveURL(/\/signin/)
  })
})
