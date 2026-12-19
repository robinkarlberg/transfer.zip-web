import { authFile } from "./support/db"
import { expect, test } from "./support/test"

const first = "lina@e2e.transfer.test"
const second = "sam@e2e.transfer.test"

test.describe("a new team owner", () => {
  test.use({ storageState: authFile("new-team") })

  test("keeps the email full width and clears duplicate errors on edit or removal", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/app")
    await page.getByRole("button", { name: "Next", exact: true }).click()
    await expect(page.getByText("2 seats available")).toBeVisible()
    await expect(page.getByText(/reached your seat capacity/i)).toHaveCount(0)
    const email = page.getByRole("textbox")
    await expect(email).toHaveCount(2)
    await email.first().fill(first)
    await email.last().fill(first.toUpperCase())
    const error = page.getByText("Duplicate email")
    await expect(error).toBeVisible()
    await expect(page.getByRole("button", { name: "Send 2 invites" })).toBeDisabled()
    await email.first().fill(second)
    await expect(error).toHaveCount(0)
    const field = await email.first().boundingBox()
    const role = await page.getByRole("combobox").first().boundingBox()
    expect(field.width).toBeGreaterThan(280)
    expect(role.y).toBeGreaterThanOrEqual(field.y + field.height)

    await email.last().fill(second)
    await expect(error).toBeVisible()
    await page.getByRole("button", { name: "Remove row" }).first().click()
    await expect(error).toHaveCount(0)
    await page.getByRole("button", { name: "Add another" }).click()
    await expect(email.last()).toHaveValue("")
    await expect(page.getByRole("button", { name: "Add another" })).toHaveCount(0)
  })

  test("retries only the failed address and keeps both seats reserved on Back", async ({ page, problems }) => {
    problems.allow(/HTTP 502 from POST .*\/api\/team\/invite$/)
    const requests = []
    await page.route("**/api/team/invite", route => {
      const body = route.request().postDataJSON()
      requests.push(body)
      if (body.email === second && requests.filter(item => item.email === second).length === 1) {
        return route.fulfill({ status: 502, json: { success: false, message: "Delivery failed" } })
      }
      return route.fulfill({ json: { success: true, seatsPurchased: 0 } })
    })
    await page.goto("/onboarding-team")
    const button = name => page.getByRole("button", { name, exact: true })
    await button("Next").click()
    const email = page.getByRole("textbox")
    await email.first().fill(first)
    await email.last().fill(second)
    await page.getByRole("combobox").last().click()
    await page.getByRole("option", { name: "Admin" }).click()
    await button("Send 2 invites").click()
    await expect(page.getByText("Delivery failed")).toBeVisible()
    await expect(page.getByText("1 seat available")).toBeVisible()
    await expect(page.getByRole("listitem").filter({ hasText: first })).toBeVisible()
    await expect(email).toHaveCount(1)
    await expect(email).toHaveValue(second)
    await expect(page.getByRole("combobox")).toHaveText("Admin")
    await email.fill(first)
    await expect(page.getByText("Delivery failed")).toHaveCount(0)
    await expect(page.getByText("Invitation already pending")).toBeVisible()
    await expect(button("Send 1 invite")).toBeDisabled()
    await email.fill(second)
    await button("Send 1 invite").click()
    await expect(page.getByRole("heading", { name: "Brand your transfers" })).toBeVisible()
    expect(requests.map(body => body.email).sort()).toEqual([first, second, second])
    expect(requests.every(body => body.onlyIfNew && !body.previewIfNeeded)).toBe(true)
    expect(requests[2].role).toBe("admin")
    await button("Back").click()
    await expect(page.getByText("All seats in use")).toBeVisible()
    await expect(page.getByText("3/3 seats used")).toBeVisible()
    await expect(email).toHaveCount(0)
    await expect(button("Add another")).toHaveCount(0)
    await button("Next").click()
    await expect(page.getByRole("heading", { name: "Brand your transfers" })).toBeVisible()
    expect(requests).toHaveLength(3)
  })
})

test.describe("a returning team owner", () => {
  test.use({ storageState: authFile("pending-team") })

  test("counts pending invitations after a reload and lets the owner finish without sending more", async ({ page }) => {
    await page.goto("/onboarding-team")
    const next = page.getByRole("button", { name: "Next", exact: true })
    await next.click()
    await expect(page.getByText("1 seat available")).toBeVisible()
    await page.reload()
    await next.click()
    await expect(page.getByRole("textbox")).toHaveCount(1)
    await expect(page.getByText("pending@e2e.transfer.test")).toBeVisible()
    await expect(page.getByText("2/3 seats used")).toBeVisible()
    await next.click()
    await page.getByRole("button", { name: "Skip & finish" }).click()
    await expect(page).toHaveURL(/\/app\/admin$/)
    await expect(page.getByRole("heading", { name: "North Studio" })).toBeVisible()
  })
})
