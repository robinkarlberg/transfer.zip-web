import { authFile } from "./support/db"
import { download, expect, field, makeFile, sha256, test } from "./support/test"

test.use({ storageState: authFile("owner") })

// The owner makes a request link, a client without an account uploads to it, the owner gets the files.
async function createRequest(page, title, { requireIdentity = false } = {}) {
  await page.goto("/app/receive")
  await page.getByRole("button", { name: "Link", exact: true }).click()
  await page.getByRole("textbox", { name: "Title" }).fill(title)
  if (requireIdentity) await page.getByRole("switch", { name: "Require name and email" }).click()
  await page.getByRole("button", { name: "Get a Request Link" }).click()
  await expect(page.getByText("Your request link was created!")).toBeVisible()
  await page.getByRole("button", { name: "View in Dashboard" }).click()
  await expect(page).toHaveURL(/\/app\/requests\/[a-f0-9]{24}$/)
  // The Preview button links to exactly what the owner would send to a client
  return { id: page.url().split("/").pop(), uploadUrl: await page.getByRole("link", { name: "Preview" }).getAttribute("href") }
}

test("a client uploads to a request link and the owner downloads the same file", async ({ page, visitor }, testInfo) => {
  const file = makeFile(testInfo, "signed contract.pdf", 150_000)
  const request = await createRequest(page, "Browser test: contract")
  await expect(page.getByText("No submissions yet")).toBeVisible()

  await visitor.goto(request.uploadUrl)
  await expect(visitor.getByText("Browser test: contract")).toBeVisible()
  await visitor.locator('input[type="file"][multiple]').setInputFiles(file.path)
  await visitor.getByLabel("Name (optional)").fill("Alex Berg")
  await visitor.getByLabel("Message (optional)").fill("Signed and scanned.")
  await visitor.getByRole("button", { name: "Upload" }).click()
  await expect(visitor.getByText("Your files were sent!")).toBeVisible({ timeout: 120_000 })

  await page.reload()
  await expect(page.getByRole("heading", { name: "Alex Berg" })).toBeVisible()
  await expect(page.getByText("1 unreviewed")).toBeVisible()
  await page.getByRole("link", { name: /1 file/ }).click()
  await expect(page).toHaveURL(/\/app\/requests\/[a-f0-9]{24}\/[a-f0-9]{24}$/)
  await expect(page.getByText("Signed and scanned.")).toBeVisible()
  await expect(page.getByText(file.name)).toBeVisible()

  const saved = await download(page, () => page.getByRole("button", { name: "Download", exact: true }).click())
  expect(saved.name).toBe(file.name)
  expect(sha256(saved.path)).toBe(file.sha256)
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled()
  await page.setViewportSize({ width: 768, height: 900 })
  await page.request.put("/api/user/settings", { data: { language: "sv" } })
  try {
    await page.reload()
    const review = page.getByRole("button", { name: "Markera som granskad" })
    await expect(review).toBeInViewport({ ratio: 1 })
    expect(await review.evaluate(button => button.scrollWidth <= button.clientWidth)).toBe(true)
  } finally {
    await page.request.put("/api/user/settings", { data: { language: "en" } })
  }
})

test("a request that requires identification will not upload without a name and email", async ({ page, visitor }, testInfo) => {
  const request = await createRequest(page, "Browser test: identified", { requireIdentity: true })
  await expect(field(page, "Name and email")).toContainText("Required")

  await visitor.goto(request.uploadUrl)
  await visitor.locator('input[type="file"][multiple]').setInputFiles(makeFile(testInfo, "id.jpg", 5_000).path)
  await visitor.getByRole("button", { name: "Upload" }).click()
  // The browser blocks the submit on the empty required field, so nothing is sent
  await expect(visitor.getByLabel("Name", { exact: true })).toBeFocused()
  await expect(visitor.getByText("Your files were sent!")).toHaveCount(0)

  await visitor.getByLabel("Name", { exact: true }).fill("Emma")
  await visitor.getByLabel("Email", { exact: true }).fill("emma@agency.test")
  await visitor.getByRole("button", { name: "Upload" }).click()
  await expect(visitor.getByText("Your files were sent!")).toBeVisible({ timeout: 120_000 })
})

test("a closed request turns clients away", async ({ page, visitor }) => {
  const request = await createRequest(page, "Browser test: closing")
  await field(page, "Status").getByRole("button").click()
  await page.getByRole("menuitemradio", { name: "Closed" }).click()
  await expect(field(page, "Status")).toContainText("Closed")

  await visitor.goto(request.uploadUrl)
  await expect(visitor.getByRole("heading", { name: "This file request is closed" })).toBeVisible()
  await expect(visitor.getByRole("button", { name: "Upload" })).toHaveCount(0)
})
