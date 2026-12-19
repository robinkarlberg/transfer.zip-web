import fs from "node:fs"
import path from "node:path"
import { test as base } from "@playwright/test"
import { ARTIFACTS, authFile, seeded } from "./support/db"
import { watch } from "./support/test"

// Screenshots of every page at phone and desktop width, for a visual review (npm run test:review).
// This records what it sees. It only fails when a page cannot be opened at all.
const OUT = path.join(ARTIFACTS, "sweep")
const VIEWPORTS = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } }
// Tall pages are cut into tiles: an image model shrinks a very tall screenshot until text is unreadable.
const TILE_HEIGHT = 1600
const SIGNED_OUT = { cookies: [], origins: [] }

// SWEEP_ONLY=settings,landing npm run test:sweep captures just the pages whose name contains one of the words
const ONLY = (process.env.SWEEP_ONLY || "").split(",").map(word => word.trim()).filter(Boolean)

const pages = () => {
  const { transfers } = seeded()
  return allPages(transfers).filter(page => ONLY.length === 0 || ONLY.some(word => page.name.includes(word)))
}

const allPages = transfers => {
  return [
    { name: "landing", url: "/", state: SIGNED_OUT },
    { name: "landing-swedish", url: "/sv", state: SIGNED_OUT },
    { name: "pricing", url: "/pricing", state: SIGNED_OUT },
    { name: "quick-transfer", url: "/quick", state: SIGNED_OUT },
    // Same page as the landing below the hero, so only the top is captured
    { name: "request-files-landing", url: "/receive", state: SIGNED_OUT, maxTiles: 1 },
    { name: "sign-in", url: "/signin", state: SIGNED_OUT },
    { name: "download-page", url: `/transfer/${transfers.emailed.secretCode}`, state: SIGNED_OUT },
    { name: "download-page-swedish", url: `/transfer/${transfers.emailed.secretCode}?lang=sv`, state: SIGNED_OUT },
    { name: "contact", url: "/contact", state: SIGNED_OUT },
    { name: "about", url: "/about-us", state: SIGNED_OUT },
    { name: "tools", url: "/tools", state: SIGNED_OUT },
    { name: "how-to", url: "/how-to", state: SIGNED_OUT },
    { name: "dashboard-new-transfer", url: "/app", state: authFile("owner") },
    { name: "dashboard-request-files", url: "/app/receive", state: authFile("owner") },
    { name: "dashboard-sent", url: "/app/sent", state: authFile("owner") },
    { name: "dashboard-transfer", url: `/app/sent/${transfers.emailed.id}`, state: authFile("owner") },
    {
      name: "dashboard-transfer-recipients", url: `/app/sent/${transfers.emailed.id}`, state: authFile("owner"),
      prepare: page => page.getByRole("button", { name: "3 people" }).click(),
    },
    { name: "dashboard-received", url: "/app/received", state: authFile("owner") },
    { name: "dashboard-requests", url: "/app/requests", state: authFile("owner") },
    { name: "dashboard-branding", url: "/app/branding", state: authFile("owner") },
    { name: "dashboard-settings", url: "/app/settings", state: authFile("owner") },
    {
      name: "team-onboarding-invites", url: "/onboarding-team", state: authFile("pending-team"),
      prepare: page => page.getByRole("button", { name: "Next", exact: true }).click(),
    },
    { name: "team-admin-overview", url: "/app/admin", state: authFile("team-owner") },
    { name: "team-admin-members", url: "/app/admin/members", state: authFile("team-owner") },
    { name: "team-admin-transfers", url: "/app/admin/transfers", state: authFile("team-owner") },
    { name: "team-admin-activity", url: "/app/admin/activity", state: authFile("team-owner") },
    { name: "team-admin-billing", url: "/app/admin/billing", state: authFile("team-owner") },
  ]
}

const manifest = []

base.beforeAll(() => {
  fs.rmSync(OUT, { recursive: true, force: true })
  fs.mkdirSync(OUT, { recursive: true })
})

/** Height of the tallest scrolling area. The dashboard scrolls inside a screen-high box, not the document. */
const contentHeight = page => page.evaluate(() => Math.max(
  document.documentElement.scrollHeight,
  ...[...document.querySelectorAll("*")]
    .filter(element => /auto|scroll/.test(getComputedStyle(element).overflowY) && element.scrollHeight > element.clientHeight)
    .map(element => element.scrollHeight),
))

base.afterAll(() => {
  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2))
})

// Listed lazily: the seeded ids only exist once global setup has run.
for (const viewportName of Object.keys(VIEWPORTS)) {
  base(`screenshots at ${viewportName} width`, async ({ browser, baseURL }) => {
    base.setTimeout(30 * 60_000)
    for (const { name, url, state, prepare, maxTiles = Infinity } of pages()) {
      const context = await browser.newContext({ baseURL, storageState: state, viewport: VIEWPORTS[viewportName] })
      const page = await context.newPage()
      const problems = []
      watch(page, problems)

      await page.goto(url)
      // The Next.js dev badge is not part of the product
      await page.addStyleTag({ content: "nextjs-portal { display: none !important }" })
      // Scroll once so lazy images load and scroll-triggered sections have appeared
      await page.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight * 0.8) {
          window.scrollTo(0, y)
          await new Promise(resolve => setTimeout(resolve, 200))
        }
        window.scrollTo(0, 0)
      })
      if (prepare) await prepare(page)
      await page.waitForTimeout(1500)

      const { width } = VIEWPORTS[viewportName]
      const sidewaysScroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
      // Content below the fold of an inner scrolling box is invisible to a full-page screenshot.
      // A screen as tall as that content lays the whole page out at once.
      const inner = await contentHeight(page)
      if (inner > await page.evaluate(() => document.documentElement.scrollHeight)) {
        await page.setViewportSize({ width, height: Math.min(inner + 40, 12_000) })
        await page.waitForTimeout(500)
      }
      const height = await page.evaluate(() => document.documentElement.scrollHeight)
      const files = []
      for (let y = 0, tile = 1; y < height && tile <= maxTiles; y += TILE_HEIGHT, tile++) {
        const file = `${name}.${viewportName}.${String(tile).padStart(2, "0")}.png`
        await page.screenshot({
          path: path.join(OUT, file), fullPage: true, animations: "disabled",
          clip: { x: 0, y, width, height: Math.min(TILE_HEIGHT, height - y) },
        })
        files.push(file)
      }
      manifest.push({ name, url, viewport: viewportName, width, height, files, sidewaysScroll, problems })
      await context.close()
    }
  })
}
