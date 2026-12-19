import { authFile, seeded } from "./support/db"
import { expect, test } from "./support/test"

test.describe("a team owner in the admin area", () => {
  test.use({ storageState: authFile("team-owner") })

  test("sees the team's seats, members and recent activity", async ({ page }) => {
    await page.goto("/app/admin")
    await expect(page.getByRole("heading", { name: "E2E Studio" })).toBeVisible()
    await expect(page.getByText("2/5", { exact: true })).toBeVisible()
    await expect(page.getByText('Marcus Member created transfer "Seeded team delivery"')).toBeVisible()

    await page.getByRole("link", { name: "Manage members" }).click()
    await expect(page.getByText("2/5 seats used")).toBeVisible()
    await expect(page.getByRole("listitem").filter({ hasText: "Tara Teamlead" })).toContainText("Owner")
    await expect(page.getByRole("listitem").filter({ hasText: "Marcus Member" })).toContainText("Member")
  })

  test("confirms the exact seat increase and asks again when the quote changes", async ({ page }) => {
    const purchases = []
    await page.route("**/api/team/invite", route => {
      const body = route.request().postDataJSON()
      purchases.push(body.purchase)
      const additionalSeats = purchases.length === 1 ? 3 : 4
      return route.fulfill({ json: { success: true, preview: {
        additionalSeats, currentQuantity: 5, targetQuantity: 5 + additionalSeats, interval: "month",
        unitAmount: 1500, amountDue: 1200, total: 1200, currency: "usd", prorationDate: 1797678000,
      } } })
    })
    await page.goto("/app/admin/members")
    await page.getByRole("button", { name: "Add user" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByLabel("Email").fill("invite@e2e.transfer.test")
    await dialog.getByRole("button", { name: "Confirm" }).click()
    await expect(dialog.getByText("3 additional seats (monthly)")).toBeVisible()
    await expect(dialog.getByText(/renews with 8 seats/)).toBeVisible()
    await dialog.getByRole("button", { name: "Buy seats and invite" }).click()
    await expect(dialog.getByText(/renews with 9 seats/)).toBeVisible()
    await expect(dialog.getByRole("alert")).toContainText("Seat usage changed")
    expect(purchases).toEqual([null, {
      additionalSeats: 3, currentQuantity: 5, targetQuantity: 8, interval: "month",
      unitAmount: 1500, amountDue: 1200, total: 1200, currency: "usd", prorationDate: 1797678000,
    }])
    await dialog.getByRole("button", { name: "Back" }).click()
    await expect(dialog.getByLabel("Email")).toHaveValue("invite@e2e.transfer.test")
  })

  test("requires another confirmation when the seat price changes", async ({ page, problems }) => {
    problems.allow(/HTTP 409 from PUT .*\/api\/team\/seats$/)
    let previews = 0
    const changes = []
    await page.route("**/api/team/seats/preview", route => {
      const amountDue = ++previews === 1 ? 1200 : 1400
      return route.fulfill({ json: { success: true, preview: {
        additionalSeats: 1, currentQuantity: 5, targetQuantity: 6, interval: "month",
        unitAmount: 1500, amountDue, total: amountDue, currency: "usd", prorationDate: 1797678000,
      } } })
    })
    await page.route("**/api/team/seats", route => {
      changes.push(route.request().postDataJSON())
      return route.fulfill({ status: 409, json: { success: false, code: "QUOTE_CHANGED", message: "The price changed. Review the new total." } })
    })
    await page.goto("/app/admin/billing")
    await page.getByRole("button", { name: "Manage seats" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("button", { name: "Add seat" }).click()
    await expect(dialog.getByText("$12.00")).toBeVisible()
    await dialog.getByRole("button", { name: "Confirm" }).click()
    await expect(dialog.getByRole("alert")).toContainText("The price changed")
    await expect(dialog.getByText("$14.00")).toBeVisible()
    await dialog.getByRole("button", { name: "Cancel" }).click()
    expect(changes).toMatchObject([{ seats: 6, currentSeats: 5, purchase: { amountDue: 1200 } }])
  })

  test("sees and can search every member's transfers", async ({ page }) => {
    await page.goto("/app/admin/transfers")
    await expect(page.getByText("1 of 1")).toBeVisible()
    await expect(page.getByText("Seeded team delivery")).toBeVisible()
    await expect(page.getByText("Marcus Member")).toBeVisible()

    await page.getByPlaceholder("Search any...").fill("no such transfer")
    await expect(page.getByText("Seeded team delivery")).toHaveCount(0)
    await page.getByPlaceholder("Search any...").fill("seeded")
    await expect(page.getByText("Seeded team delivery")).toBeVisible()
  })

  test("filters the activity feed by kind", async ({ page }) => {
    await page.goto("/app/admin/activity")
    const items = page.getByRole("listitem")
    await expect(items).toHaveCount(3)

    await page.getByRole("button", { name: "Transfers", exact: true }).click()
    await expect(items).toHaveCount(1)
    await expect(items.first()).toContainText("created transfer")

    await page.getByRole("button", { name: "People", exact: true }).click()
    await expect(items).toHaveCount(2)
    await expect(page.getByText("joined the team")).toBeVisible()
  })

  test("can open every admin section", async ({ page }) => {
    await page.goto("/app/admin")
    for (const [link, heading] of [["Requests", "Requests"], ["Branding", "Branding"], ["Billing", "Billing"], ["Activity", "Activity"], ["Members", "Members"]]) {
      await page.getByRole("link", { name: link, exact: true }).click()
      await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible()
    }
  })
})

test.describe("a regular team member", () => {
  test.use({ storageState: authFile("team-member") })

  test("is kept out of the admin area but keeps their own transfers", async ({ page }) => {
    await page.goto("/app/admin")
    await expect(page).not.toHaveURL(/\/app\/admin/)

    await page.goto("/app/sent")
    await expect(page.getByRole("link", { name: "Seeded team delivery" })).toBeVisible()
  })
})

test.describe("Team layout and permissions", () => {
  test.use({ storageState: authFile("team-owner") })

  test("keeps the active member's identity readable on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/app/admin/members")
    const row = page.getByRole("listitem").filter({ hasText: "Marcus Member" })
    await expect(row.getByText("Marcus Member")).toBeVisible()
    await expect(row.getByText(seeded().teamMember.email)).toBeVisible()
    await expect(row.getByRole("link", { name: "1 transfer" })).toBeVisible()
    await row.getByRole("button", { name: "Manage " + seeded().teamMember.email }).click()
    await expect(page.getByRole("menuitem", { name: "Promote to Admin" })).toBeVisible()
  })

  test("keeps Back and Billing on screen at tablet width and shows plan cost", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 960 })
    await page.goto("/app/admin")
    const billing = page.getByRole("link", { name: "Billing", exact: true })
    await expect(page.getByRole("link", { name: "Back", exact: true })).toBeInViewport({ ratio: 1 })
    await expect(billing).toBeInViewport({ ratio: 1 })
    await billing.click()
    await expect(page.getByText("Monthly plan price")).toBeVisible()
    await expect(page.getByText("$75", { exact: true })).toBeVisible()
    await expect(page.getByText("Renews on")).toBeVisible()
    await expect(page.getByText("2/5 seats used")).toBeVisible()
  })
})

test.describe("an admin with a spare seat", () => {
  test.use({ storageState: authFile("team-admin") })
  test("can invite a member but cannot promote them or buy seats", async ({ page }) => {
    await page.goto("/app/admin/members")
    const row = page.getByRole("listitem").filter({ hasText: "Chris Colleague" })
    await expect(row).toBeVisible()
    await expect(row.getByRole("button")).toHaveCount(0)
    await expect(page.getByRole("link", { name: "Billing" })).toHaveCount(0)
    await page.getByRole("button", { name: "Add user" }).click()
    await expect(page.getByRole("dialog").getByRole("textbox")).toBeVisible()
    await expect(page.getByRole("dialog").getByRole("combobox")).toHaveCount(0)
  })
})

test.describe("a transfer past the plan's manual expiry limit", () => {
  test.use({ storageState: authFile("second-owner") })
  test("cannot be shortened through Extend expiry", async ({ page }) => {
    await page.goto("/app/admin/transfers")
    await expect(page.getByText("Extended storyboard")).toBeVisible()
    await page.getByRole("button", { name: "Actions" }).click()
    await expect(page.getByRole("menuitem", { name: "Extend expiry" })).toBeDisabled()
  })
})

test("branded downloads stay in front of the background with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/transfer/" + seeded().transfers.branded.secretCode)
  await expect(page.getByRole("heading", { name: "Extended storyboard" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible()
  const image = page.getByRole("img", { name: "Branding Background Image" })
  await expect(image).toBeVisible()
  // Include the decorative image in hit testing to check what actually paints on top.
  await image.evaluate(element => { element.style.pointerEvents = "auto" })
  await page.getByRole("button", { name: "Download", exact: true }).click({ trial: true })
})
