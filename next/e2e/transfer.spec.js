import { resolve } from "node:path"
import { writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { authFile, seeded } from "./support/db"
import { download, expect, field, makeFile, sha256, test } from "./support/test"

test.use({ storageState: authFile("owner") })

// Uploads go through the real storage node, so this is the path a paying customer takes.
async function upload(page, files, title) {
  await page.goto("/app")
  await page.locator('input[type="file"][multiple]').setInputFiles(files.map(file => file.path))
  await page.getByRole("button", { name: "Link", exact: true }).click()
  await page.getByRole("textbox", { name: "Title" }).fill(title)
  await page.getByRole("button", { name: "Get Link" }).click()
  await expect(page.getByText("Your files were uploaded!")).toBeVisible({ timeout: 120_000 })
  await page.getByRole("button", { name: "View transfer" }).click()
  await expect(page).toHaveURL(/\/app\/sent\/[a-f0-9]{24}$/)
  const id = page.url().split("/").pop()
  const { transfer } = await (await page.request.get(`/api/transfer/${id}`)).json()
  return transfer
}

test("a file uploaded from the dashboard downloads intact from the public link", async ({ page, visitor }, testInfo) => {
  const file = makeFile(testInfo, "holiday photo.jpg", 300_000)
  const transfer = await upload(page, [file], "Browser test: single file")

  await expect(page.getByRole("heading", { name: "Browser test: single file" })).toBeVisible()
  await expect(page.getByRole("listitem").filter({ hasText: file.name })).toBeVisible()
  await expect(field(page, "Shared via")).toContainText("Link")
  await expect(field(page, "Downloads")).toContainText("0")

  await visitor.goto(transfer.downloadUrl)
  await expect(visitor.getByRole("heading", { name: "Browser test: single file" })).toBeVisible()
  await expect(visitor.getByText("From Olivia Owner")).toBeVisible()
  await expect(visitor.getByText(file.name)).toBeVisible()
  const saved = await download(visitor, () => visitor.getByRole("button", { name: "Download", exact: true }).click())
  expect(saved.name).toBe(file.name)
  expect(sha256(saved.path)).toBe(file.sha256)

  // The sender sees that it was opened and downloaded
  await expect(visitor.getByRole("button", { name: "Download", exact: true })).toBeEnabled()
  await page.reload()
  await expect(field(page, "Downloads")).toContainText("1")
  await expect(field(page, "Views")).toContainText("1")
})

test("several files download as one zip containing all of them", async ({ page, visitor }, testInfo) => {
  const files = [makeFile(testInfo, "contract.pdf", 120_000), makeFile(testInfo, "logo.png", 80_000)]
  const transfer = await upload(page, files, "Browser test: two files")

  await visitor.goto(transfer.downloadUrl)
  const saved = await download(visitor, () => visitor.getByRole("button", { name: "Download", exact: true }).click())
  expect(saved.name).toMatch(/\.zip$/)
  const listing = execFileSync("unzip", ["-Z1", saved.path], { encoding: "utf8" }).trim().split("\n").sort()
  expect(listing).toEqual(["contract.pdf", "logo.png"])

  const extracted = testInfo.outputPath("extracted")
  execFileSync("unzip", ["-q", saved.path, "-d", extracted])
  for (const file of files) expect(sha256(`${extracted}/${file.name}`)).toBe(file.sha256)
})

test("previews a single file or a selection from a ZIP without counting a download", async ({ page, visitor }, testInfo) => {
  const notes = makeFile(testInfo, "brief.txt", 1)
  const text = "<b>Final client notes</b>"
  writeFileSync(notes.path, text)
  const single = await upload(page, [notes], "Browser test: single preview")
  await visitor.setViewportSize({ width: 390, height: 844 })
  await visitor.goto(single.downloadUrl)
  await visitor.getByRole("button", { name: "Preview", exact: true }).click()
  const dialog = visitor.getByRole("dialog")
  await expect(dialog.getByText(text, { exact: true })).toBeVisible()
  await visitor.keyboard.press("Escape")
  await page.reload()
  await expect(field(page, "Downloads")).toContainText("0")

  const other = makeFile(testInfo, "instructions.txt", 1)
  writeFileSync(other.path, "Deliver the originals")
  const photo = { path: resolve("public/img/icon.png"), name: "icon.png" }
  const group = await upload(page, [notes, other, photo], "Browser test: multiple previews")
  await visitor.goto(group.downloadUrl)
  await visitor.getByRole("button", { name: "Preview", exact: true }).click()
  await dialog.getByRole("button", { name: photo.name }).click()
  const image = dialog.getByRole("img", { name: photo.name })
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0)
  await expect(dialog).toBeInViewport({ ratio: 1 })
  await dialog.getByRole("button", { name: "Back" }).click()
  await dialog.getByRole("button", { name: other.name }).click()
  await expect(dialog.getByText("Deliver the originals")).toBeVisible()
  await dialog.getByRole("button", { name: "Back" }).click()
  await dialog.getByRole("button", { name: notes.name }).click()
  await expect(dialog.getByText(text, { exact: true })).toBeVisible()
  await visitor.keyboard.press("Escape")
  await page.reload()
  await expect(field(page, "Downloads")).toContainText("0")
})

test("the sender's own visit to the link is not counted as a view", async ({ page }, testInfo) => {
  const transfer = await upload(page, [makeFile(testInfo, "draft.txt", 2_000)], "Browser test: own visit")
  await page.goto(transfer.downloadUrl)
  await expect(page.getByRole("heading", { name: "Browser test: own visit" })).toBeVisible()
  await page.goto(`/app/sent/${transfer.id}`)
  await expect(field(page, "Views")).toContainText("0")
})

test("deleting a transfer removes it from the dashboard and kills the link", async ({ page, visitor }, testInfo) => {
  const transfer = await upload(page, [makeFile(testInfo, "old.txt", 2_000)], "Browser test: to delete")

  await page.getByRole("button", { name: "Delete transfer" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click()
  await expect(page).toHaveURL(/\/app\/sent$/)
  await expect(page.getByRole("link", { name: "Browser test: to delete" })).toHaveCount(0)

  const response = await visitor.goto(transfer.downloadUrl)
  expect(response.status()).toBe(404)
})

test("a missing storage object does not count as a download", async ({ visitor, problems }) => {
  const { branded } = seeded().transfers
  problems.allow(/3050\/download/)
  const activity = []
  visitor.on("request", request => {
    if (request.url().includes("/downloaded")) activity.push(request.url())
  })
  await visitor.goto("/transfer/" + branded.secretCode)
  await visitor.getByRole("button", { name: "Download", exact: true }).click()
  await expect(visitor.getByText("Download failed. Please try again.")).toBeVisible()
  expect(activity).toEqual([])
})
