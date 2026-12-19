import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { test as base, expect } from "@playwright/test"
import { baseURL } from "./db"

export { expect }

// Noise that says nothing about the app. Failed requests are recorded from the response itself, with the URL.
const IGNORED = [
  /Download the React DevTools/,
  /\[Fast Refresh\]/,
  /\[HMR\]/,
  /Failed to load resource/,
  // Thrown now and then by Turbopack's own dev-mode timing code while a 404 page renders. Not in production builds.
  /Failed to execute 'measure' on 'Performance'/,
]

/** Records script errors and failed requests on a page: failures a user hits that no assertion looks for. */
export function watch(page, problems) {
  page.on("pageerror", error => {
    if (!IGNORED.some(pattern => pattern.test(error.message))) problems.push(`uncaught error: ${error.message}`)
  })
  page.on("console", message => {
    if (message.type() !== "error") return
    const text = message.text()
    if (!IGNORED.some(pattern => pattern.test(text))) problems.push(`console error: ${text}`)
  })
  page.on("response", response => {
    const status = response.status()
    const url = new URL(response.url())
    // In development the storage node fails 10% of upload calls on purpose (randomHttpErrorInDev)
    // to exercise the uploader's retries. The upload still has to finish for the test to pass.
    if (status === 500 && url.origin !== new URL(baseURL()).origin && url.pathname.startsWith("/upload/")) return
    // A page that answers 404 is for the test to assert. A missing image, script or API route is not.
    if (status >= 500 || (status >= 400 && !response.request().isNavigationRequest())) {
      problems.push(`HTTP ${status} from ${response.request().method()} ${response.url()}`)
    }
  })
}

export const test = base.extend({
  // Every test fails if the browser logged an error or a request failed, whatever else it asserted.
  // A test that provokes a failure on purpose names it first: problems.allow(/pattern/)
  problems: [async ({ context }, use) => {
    const problems = []
    const allowed = []
    problems.allow = pattern => allowed.push(pattern)
    context.on("page", page => watch(page, problems))
    await use(problems)
    const unexpected = problems.filter(problem => !allowed.some(pattern => pattern.test(problem)))
    expect(unexpected, "errors in the browser during this test").toEqual([])
  }, { auto: true }],

  /** A second, signed-out browser: the client who receives a link. */
  visitor: async ({ browser, problems }, use) => {
    const context = await browser.newContext({ baseURL: baseURL(), storageState: { cookies: [], origins: [] } })
    context.on("page", page => watch(page, problems))
    await use(await context.newPage())
    await context.close()
  },
})

/** A file with random content, so a download can be compared byte for byte with what was uploaded. */
export function makeFile(testInfo, name, size = 200_000) {
  const filePath = testInfo.outputPath("uploads", name)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, crypto.randomBytes(size))
  return { path: filePath, name, size, sha256: sha256(filePath) }
}

export const sha256 = filePath => crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex")

/** The value shown under a label on the transfer and request "ticket" cards. */
export const field = (page, label) => page.getByText(label, { exact: true }).locator("xpath=..")

/** Clicks whatever starts a download and returns the saved file. */
export async function download(page, trigger) {
  const [file] = await Promise.all([page.waitForEvent("download"), trigger()])
  return { name: file.suggestedFilename(), path: await file.path() }
}
