import { getDownloadStatus, getDownloadToken, registerTransferDownloaded } from "./Api"
import { trackError } from "./errorTracking"
import { sleep } from "../utils"
import { getTranslator } from "../i18n/translate"

export async function downloadTransfer(secretCode, recipientToken) {
  const { nodeUrl, token } = await getDownloadToken(secretCode)
  const frame = document.createElement("iframe")
  frame.name = crypto.randomUUID()
  frame.hidden = true
  const form = document.createElement("form")
  form.method = "POST"
  form.action = nodeUrl + "/download"
  form.target = frame.name
  const field = document.createElement("input")
  field.type = "hidden"
  field.name = "token"
  field.value = token
  form.append(field)
  document.body.append(frame, form)
  form.submit()
  form.remove()

  // Keep the native download manager for large files and redirects across storage domains.
  const t = getTranslator(document.documentElement.lang)
  try {
    const deadline = Date.now() + 30000
    let delay = 100
    while (Date.now() < deadline) {
      await sleep(delay)
      const { status } = await getDownloadStatus(nodeUrl, token)
      if (status === "failed") throw new Error(t("Download failed. Please try again."))
      if (status === "started") {
        await registerTransferDownloaded(secretCode, recipientToken).catch(err => trackError("transfer.downloaded", err))
        return
      }
      delay = Math.min(delay * 2, 2000)
    }
    throw new Error(t("Could not confirm the download. Check your downloads before retrying."))
  } finally {
    setTimeout(() => frame.remove(), 60000)
  }
}
