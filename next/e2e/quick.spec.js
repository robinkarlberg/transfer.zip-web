import { download, expect, makeFile, sha256, test } from "./support/test"

// Quick Transfer is the free product: no account, two browsers, relayed through the signaling server.
// `page` is the sender, `visitor` is the other device.

async function startSending(page, file) {
  await page.goto("/quick")
  await page.locator('input[type="file"][multiple]').setInputFiles(file.path)
  await page.getByRole("button", { name: "Send", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Ready to send" })).toBeVisible()
  await expect(page.getByText("Waiting for the other device")).toBeVisible()
}

/** The share link as shown next to the Copy button, which leaves out the protocol. */
const shareLink = async page => `http://${await page.locator("span.truncate").filter({ hasText: "/quick" }).innerText()}`

test("a file sent by link arrives intact on the other device", async ({ page, visitor }, testInfo) => {
  const file = makeFile(testInfo, "raw footage.mov", 2_000_000)
  await startSending(page, file)

  const saved = await download(visitor, async () => visitor.goto(await shareLink(page)))
  expect(saved.name).toBe(file.name)
  expect(sha256(saved.path)).toBe(file.sha256)

  await expect(visitor.getByRole("heading", { name: "Done!" })).toBeVisible()
  await expect(visitor.getByText("Saved to your downloads.")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Done!" })).toBeVisible()
  await expect(page.getByText("Your files have landed.")).toBeVisible()
})

test("the 6-digit code pairs two devices without a link", async ({ page, visitor }, testInfo) => {
  const file = makeFile(testInfo, "invoice.pdf", 50_000)
  await startSending(page, file)
  const code = (await page.getByLabel(/^Code \d/).getAttribute("aria-label")).replace(/\D/g, "")
  expect(code).toHaveLength(6)

  await visitor.goto("/quick")
  await visitor.getByRole("textbox", { name: "Have a code?" }).fill(code)
  const saved = await download(visitor, () => visitor.getByRole("button", { name: "Connect" }).click())
  expect(sha256(saved.path)).toBe(file.sha256)
  await expect(page.getByRole("heading", { name: "Done!" })).toBeVisible()
})

test("a link whose sender closed the tab waits instead of delivering anything", async ({ page, visitor }, testInfo) => {
  await startSending(page, makeFile(testInfo, "notes.txt", 1_000))
  const link = await shareLink(page)
  await page.close()

  // The relay holds a session for 5 minutes so a phone that lost signal can resume.
  // Until then the other device is told to wait. After that the link reads as expired.
  await visitor.goto(link)
  await expect(visitor.getByText("Waiting for the other device to come back")).toBeVisible({ timeout: 60_000 })
  await expect(visitor.getByRole("heading", { name: "Done!" })).toHaveCount(0)
})

test("a mistyped code says so instead of hanging", async ({ page, problems }) => {
  problems.allow(/PeerNotFoundError/)
  await page.goto("/quick")
  await page.getByRole("textbox", { name: "Have a code?" }).fill("000000")
  await page.getByRole("button", { name: "Connect" }).click()
  await expect(page.getByRole("heading", { name: "That code didn't work" })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole("link", { name: "Try another code" })).toBeVisible()
})
