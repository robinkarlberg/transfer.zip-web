// Sends the screenshots from `npm run test:sweep` to an image model and collects what it finds.
//
//   npm run test:review                  every page
//   npm run test:review -- settings      only pages whose name contains "settings"
//
// One Codex run per page, one at a time, without the shared background server (--no-daemon),
// read-only, and without saving a session. REVIEW_MODEL and REVIEW_EFFORT override the defaults.
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const SWEEP = path.join(path.dirname(fileURLToPath(import.meta.url)), ".artifacts", "sweep")
const REPORT = path.join(SWEEP, "review.md")
// gpt-6.1-sol is refused for Codex with a ChatGPT login ("model is not supported"). gpt-6-sol is the
// closest model that login offers. Set REVIEW_MODEL to change it.
const MODEL = process.env.REVIEW_MODEL || "gpt-6-sol"
const EFFORT = process.env.REVIEW_EFFORT || "medium"
const words = process.argv.slice(2)

if (!fs.existsSync(path.join(SWEEP, "manifest.json"))) {
  console.error("No screenshots found. Run `npm run test:sweep` first.")
  process.exit(1)
}

const manifest = JSON.parse(fs.readFileSync(path.join(SWEEP, "manifest.json"), "utf8"))
const pages = new Map()
for (const entry of manifest) {
  if (words.length > 0 && !words.some(word => entry.name.includes(word))) continue
  if (!pages.has(entry.name)) pages.set(entry.name, [])
  pages.get(entry.name).push(entry)
}
if (pages.size === 0) {
  console.error(`No page matches ${words.join(", ")}. Pages: ${[...new Set(manifest.map(entry => entry.name))].join(", ")}`)
  process.exit(1)
}

function prompt(name, entries) {
  const images = entries.flatMap(entry => entry.files.map((file, i) =>
    `${file}: ${entry.viewport}, ${entry.width}px wide, part ${i + 1} of ${entry.files.length}`))
  const recorded = [...new Set(entries.flatMap(entry => [
    ...entry.problems, ...(entry.sidewaysScroll ? [`the page scrolls sideways at ${entry.width}px`] : []),
  ]))]
  return `You are checking screenshots of a web app for visual defects before a release.
Judge only what is visible in the attached images. Do not run commands and do not read files.

Page: ${name} (${entries[0].url})
The images, in the order attached:
${images.map((line, i) => `${i + 1}. ${line}`).join("\n")}

Context:
- A tall page is cut into consecutive parts. Content cut at the top or bottom edge of an image continues in the next part and is not a defect.
- This is a local test environment with seeded data: people like Olivia Owner, addresses ending in .test.
${name.includes("swedish") ? "- This is the Swedish version. English product text is a defect. Brand names, file names and people's names are not.\n" : ""}${recorded.length > 0 ? `- The browser recorded these problems on this page: ${recorded.join("; ")}\n` : ""}
Report only what a real user would notice as broken or careless:
- text that is clipped, cut off, overlapping other content or spilling out of its box
- elements that overlap each other, sit visibly out of line with their neighbours, or have clearly uneven spacing
- broken or missing images, and empty boxes where content should be
- text that is hard to read against its background
- layout that does not fit the phone width
- wrong, placeholder or untranslated wording, and typos

Do not report matters of taste and do not propose redesigns. If you are not sure something is a defect, leave it out.

Answer in Markdown, one bullet per defect, most serious first:
- **high|medium|low** \`file name\` - where in the image - what is wrong
If there are none, answer exactly: No defects found.`
}

// An empty directory outside the repository: the agent gets nothing to read except the attached images
const workdir = fs.mkdtempSync(path.join(os.tmpdir(), "sweep-review-"))
const sections = []
let failed = 0

for (const [name, entries] of pages) {
  const files = entries.flatMap(entry => entry.files)
  const answer = path.join(workdir, `${name}.md`)
  process.stdout.write(`${name} (${files.length} image${files.length === 1 ? "" : "s"}) ... `)
  const run = spawnSync("codex", [
    "--no-daemon", "exec", "--skip-git-repo-check", "--ephemeral", "--sandbox", "read-only",
    "--model", MODEL, "-c", `model_reasoning_effort="${EFFORT}"`, "--cd", workdir, "--output-last-message", answer,
    ...files.flatMap(file => ["--image", path.join(SWEEP, file)]),
  ], { input: prompt(name, entries), encoding: "utf8", timeout: 15 * 60_000, maxBuffer: 64 * 1024 * 1024 })

  if (run.status !== 0 || !fs.existsSync(answer)) {
    failed++
    const reason = run.error ? run.error.message : (run.stderr || run.stdout || "").trim().split("\n").slice(-6).join("\n")
    console.log("failed")
    sections.push(`## ${name}\n\nReview did not run:\n\n\`\`\`\n${reason}\n\`\`\``)
    continue
  }
  const text = fs.readFileSync(answer, "utf8").trim()
  console.log(text === "No defects found." ? "clean" : `${(text.match(/^- /gm) || []).length} finding(s)`)
  sections.push(`## ${name}\n\n${entries[0].url}\n\n${text}`)
}

fs.rmSync(workdir, { recursive: true, force: true })
fs.writeFileSync(REPORT, `# Visual review\n\nModel: ${MODEL}. Screenshots: ${SWEEP}\n\n${sections.join("\n\n")}\n`)
console.log(`\nReport: ${REPORT}`)
process.exit(failed > 0 ? 1 : 0)
