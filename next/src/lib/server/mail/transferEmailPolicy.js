/** @param {import("../mongoose/models/EmailJob").default} job */
export function notificationPreference(job) {
  if (job.kind === "expiry-warning") return "expiryWarnings"
  if (job.kind === "expired") return "expiredWithoutDownloads"
  if (job.kind === "transfer-reminder" && job.automatic) return "recipientReminders"
  return null
}

/** @param {import("../mongoose/models/EmailJob").default} job
 * @param {import("../mongoose/models/Transfer").default | null} transfer */
export function transferEmailAction(job, transfer, now = new Date()) {
  if (!transfer) return job.kind === "expired" ? "deliver" : "cancel"
  const expired = transfer.expiresAt && transfer.expiresAt <= now
  const sameExpiry = Number(transfer.expiresAt || 0) === Number(job.transferExpiresAt || 0)
  if (job.notificationUser && String(transfer.author) !== String(job.notificationUser)) return "cancel"
  if (job.kind === "expired") {
    return expired && sameExpiry && transfer.downloads.length === 0 ? "deliver" : "cancel"
  }
  if (expired) return "cancel"
  if (!transfer.finishedUploading) return "wait"
  if (job.kind === "expiry-warning" && (!sameExpiry || transfer.downloads.length > 0)) return "cancel"
  if (job.kind === "transfer-reminder") {
    const recipient = transfer.emailsSharedWith.find(entry => entry.token === job.recipientToken)
    if (!recipient || recipient.downloadedAt || Number(recipient.lastReminderAt) !== Number(job.reminderAt)) return "cancel"
    if (!sameExpiry) return job.firstAttemptAt ? "cancel" : "refresh"
  }
  return "deliver"
}
