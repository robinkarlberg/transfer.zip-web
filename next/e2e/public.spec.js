import { seeded } from "./support/db"
import { expect, test } from "./support/test"

test.use({ storageState: { cookies: [], origins: [] } })

/** Scrolls the whole page so lazy images load and scroll-triggered sections render. */
async function scrollThrough(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight * 0.8) {
      window.scrollTo(0, y)
      await new Promise(resolve => setTimeout(resolve, 150))
    }
    window.scrollTo(0, 0)
  })
}

const brokenImages = page => page.evaluate(() => [...document.images]
  .filter(image => image.complete && image.naturalWidth === 0 && image.getAttribute("src"))
  .map(image => image.getAttribute("src")))

/** Wider than the screen means a sideways scrollbar on a phone. */
const overflowsSideways = page => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)

test.describe("the landing page", () => {
  test("renders every section with working images", async ({ page }) => {
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1 })).toContainText("way to send files.")
    await scrollThrough(page)

    const sections = [
      "Your work. Your brand.", "Make it easy for clients to send you files.", "Clients who forget to download get a reminder.",
      "Give everyone time to download.", "One plan for the whole team.", "How does Transfer.zip compare?",
      "100% renewable energy.", "Less to spend, more to send.", "Frequently asked questions",
    ]
    for (const name of sections) {
      const title = page.getByRole("heading", { name }).or(page.getByText(name, { exact: true })).first()
      await title.scrollIntoViewIfNeeded()
      await expect(title, name).toBeVisible()
    }
    expect(await brokenImages(page)).toEqual([])
  })

  test("answers a question from the FAQ when it is opened", async ({ page }) => {
    await page.goto("/")
    const question = page.getByRole("button", { name: "What happens to my files when they expire?" })
    await question.scrollIntoViewIfNeeded()
    await expect(page.getByText("extended once by 30 days")).toHaveCount(0)
    await question.click()
    await expect(page.getByText("extended once by 30 days")).toBeVisible()
  })

  test("is available in Swedish, with a way back to English", async ({ page }) => {
    await page.goto("/sv")
    await expect(page.locator("html")).toHaveAttribute("lang", "sv")
    await expect(page.getByRole("heading", { level: 1 })).toContainText("sättet att skicka filer.")
    await scrollThrough(page)
    expect(await brokenImages(page)).toEqual([])

    await page.getByRole("button", { name: "Välj språk" }).first().click()
    await page.getByRole("dialog").getByRole("link", { name: "English" }).click()
    await expect(page).toHaveURL(/localhost:3000\/$/)
    await expect(page.locator("html")).toHaveAttribute("lang", "en")
  })

  test("opens its menu on a phone and does not scroll sideways", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/")
    // The hero has no menu on a phone. It arrives with the header that appears on scroll.
    await page.mouse.wheel(0, 1600)
    await page.getByRole("button", { name: "Open menu" }).click()
    for (const name of ["Quick Transfer", "Request Files", "Pricing", "Sign in"]) {
      await expect(page.getByRole("link", { name }).filter({ visible: true }).first(), name).toBeVisible()
    }
    await page.getByRole("button", { name: "Close menu" }).click()
    await scrollThrough(page)
    expect(await overflowsSideways(page)).toBe(false)
  })
})

test("the pricing page switches between yearly and monthly prices", async ({ page }) => {
  await page.goto("/pricing")
  // The price is an animated digit roller: its markup holds every digit, so read what is
  // exposed to assistive technology, which is the number a visitor actually sees.
  const starter = page.getByRole("columnheader").filter({ hasText: "Starter" })
  const price = async () => (await starter.ariaSnapshot()).replace(/\s+/g, "")
  await expect.poll(price).toContain("$6/mo")
  await page.getByRole("radio", { name: "Monthly" }).check()
  await expect.poll(price).toContain("$9/mo")
  await page.getByRole("radio", { name: "Yearly" }).check()
  await expect.poll(price).toContain("$6/mo")
})

test.describe("signed-out visitors", () => {
  test("are sent to sign in when they open the dashboard", async ({ page }) => {
    await page.goto("/app/sent")
    await expect(page).toHaveURL(/\/signin/)
    await expect(page.getByRole("heading", { name: "Welcome!" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Sign In with Google" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Sign In with Email" })).toBeVisible()
  })

  test("see a download page for a transfer, without the sender's private details", async ({ page }) => {
    const { transfers } = seeded()
    await page.goto(`/transfer/${transfers.emailed.secretCode}`)
    await expect(page.getByRole("heading", { name: "Seeded campaign files" })).toBeVisible()
    await expect(page.getByText("3 files")).toBeVisible()
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled()
    const html = await page.content()
    for (const secret of ["owner@e2e.transfer.test", "alex@studio.test", "emma@agency.test"]) expect(html).not.toContain(secret)
  })

  test("get a clear 404 for a link that does not exist", async ({ page }) => {
    const missing = await page.goto("/transfer/00000000-0000-0000-0000-000000000000")
    expect(missing.status()).toBe(404)
    await expect(page.getByRole("heading", { name: "Transfer not found" })).toBeVisible()

    const unknown = await page.goto("/this-page-does-not-exist")
    expect(unknown.status()).toBe(404)
  })
})

// Every public page: it answers, has one main heading, loads its images, and fits a phone screen.
const PAGES = [
  "/pricing", "/receive", "/quick", "/about-us", "/contact", "/signin",
  "/legal/privacy-policy", "/legal/terms-and-conditions",
  "/tools", "/tools/zip-files-online", "/tools/unzip-files-online", "/tools/download-time-calculator", "/tools/convert-heic-to-jpg",
  "/how-to", "/how-to/transfer-files-from-iphone-to-pc", "/comparison/wetransfer", "/alternative/wetransfer",
  "/sv/om-oss", "/sv/snabb", "/sv/ta-emot",
]

test.describe("public pages on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } })

  for (const path of PAGES) {
    test(`${path} loads and fits the screen`, async ({ page, problems }) => {
      // The support form asks who is signed in. Nobody is, and 401 is the designed answer.
      if (path === "/contact") problems.allow(/HTTP 401 from GET .*\/api\/megadesk-identity/)
      const response = await page.goto(path)
      expect(response.status()).toBe(200)
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
      await scrollThrough(page)
      expect(await brokenImages(page), "images that failed to load").toEqual([])
      expect(await overflowsSideways(page), "page is wider than a phone screen").toBe(false)
    })
  }
})
