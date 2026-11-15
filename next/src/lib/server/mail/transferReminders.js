import Transfer from "../mongoose/models/Transfer"
import { sendTransferExpiry, sendTransferReminder } from "./mail"
import { logError } from "../errors"
import { AUTO_EXTENSION_MS, expiryWarningAt, REMINDER_COOLDOWN_MS } from "@/lib/transferNotifications"
import { FREE_PLAN } from "@/lib/pricing"

// Only tracked recipients count: legacy emails without a token never record a download.
/** @param {import("../mongoose/models/Transfer").default} transfer */
export function shouldAutoExtend(transfer) {
  const author = transfer.author
  return !transfer.transferRequest && !transfer.autoExtendedAt
    && !!author && author.notificationSettings.autoExtend && author.getPlan() !== FREE_PLAN.id
    && transfer.emailsSharedWith.some(recipient => recipient.token && !recipient.downloadedAt)
}

/** @param {import("../mongoose/models/Transfer").default} transfer */
export async function queueRecipientReminders(transfer) {
  for (const recipient of transfer.emailsSharedWith.filter(entry => entry.reminderPendingAt)) {
    const reminderAt = recipient.reminderPendingAt
    await sendTransferReminder(recipient.email, {
      name: transfer.name || "Untitled Transfer", language: transfer.language,
      link: await transfer.getDownloadLink(recipient.token), expiresAt: transfer.expiresAt,
      brand: transfer.brandProfile ? transfer.brandProfile.toJsonAsClient() : undefined,
      queueKey: `transfer-reminder/${transfer._id}/${recipient.token}/${reminderAt.getTime()}/${Number(transfer.expiresAt) || 0}`,
      transferId: transfer._id, recipientToken: recipient.token, reminderAt,
      automatic: recipient.reminderAutomatic, notificationUser: transfer.author ? transfer.author._id : undefined,
      quotaEmail: transfer.authorEmail,
    })
    await Transfer.updateOne({
      _id: transfer._id,
      emailsSharedWith: { $elemMatch: { token: recipient.token, reminderPendingAt: reminderAt } },
    }, { $unset: { "emailsSharedWith.$.reminderPendingAt": 1 } })
  }
}

/** @param {import("../mongoose/models/Transfer").default} transfer */
export async function queueExpiryNotification(transfer, expired) {
  const extend = shouldAutoExtend(transfer)
  if (expired && extend) {
    // Matching on expiresAt keeps this from overriding an expiry the owner changed meanwhile.
    await Transfer.updateOne({ _id: transfer._id, expiresAt: transfer.expiresAt, autoExtendedAt: null }, {
      $set: { expiresAt: new Date(transfer.expiresAt.getTime() + AUTO_EXTENSION_MS), autoExtendedAt: new Date() },
    })
    return
  }
  const field = expired ? "expiryProcessedFor" : "expiryWarningFor"
  const setting = expired ? "expiredWithoutDownloads" : "expiryWarnings"
  const author = transfer.author
  // No warning before an extension: the transfer is not about to expire.
  if (!extend && !transfer.transferRequest && author && transfer.downloads.length === 0 && author.notificationSettings[setting]) {
    await sendTransferExpiry(author.email, {
      name: transfer.name || "Untitled Transfer", language: author.language,
      expiresAt: transfer.expiresAt, expired,
      link: `${process.env.SITE_URL}/app/sent${expired ? "" : `/${transfer._id}`}`,
      brand: transfer.brandProfile ? transfer.brandProfile.toJsonAsClient() : undefined,
      queueKey: `transfer-${expired ? "expired" : "expiry-warning"}/${transfer._id}/${transfer.expiresAt.getTime()}`,
      transferId: transfer._id, notificationUser: author._id,
      nextAttemptAt: expired ? new Date() : expiryWarningAt(transfer.uploadedAt || transfer.createdAt, transfer.expiresAt),
    })
  }
  // Cleanup waits for this marker, so a queued expiry notice survives deletion.
  await Transfer.updateOne({ _id: transfer._id, expiresAt: transfer.expiresAt }, {
    $set: { [field]: transfer.expiresAt },
  })
}

export async function queueTransferReminders() {
  const now = new Date()
  const transfers = await Transfer.find({
    finishedUploading: true, transferRequest: null,
    $or: [
      { "emailsSharedWith.reminderPendingAt": { $exists: true } },
      { "emailsSharedWith.reminderDueAt": { $lte: now } },
    ],
  }).select("-files -views -downloads").sort({ updatedAt: 1 }).limit(20).populate("author").populate("brandProfile")

  for (const transfer of transfers) {
    try {
      const active = !transfer.expiresAt || transfer.expiresAt > now
      for (const recipient of transfer.emailsSharedWith.filter(entry => entry.reminderDueAt && entry.reminderDueAt <= now)) {
        const send = active && !recipient.downloadedAt && !recipient.lastReminderAt
          && transfer.author && transfer.author.notificationSettings.recipientReminders
        const update = { $unset: { "emailsSharedWith.$.reminderDueAt": 1 } }
        if (send) update.$set = {
          "emailsSharedWith.$.reminderPendingAt": now,
          "emailsSharedWith.$.lastReminderAt": now,
          "emailsSharedWith.$.reminderAutomatic": true,
        }
        const claim = await Transfer.updateOne({
          _id: transfer._id, expiresAt: transfer.expiresAt || null,
          emailsSharedWith: { $elemMatch: {
            token: recipient.token, reminderDueAt: recipient.reminderDueAt, lastReminderAt: recipient.lastReminderAt || null,
            ...(send ? { downloadedAt: null } : {}),
          } },
        }, update)
        if (send && claim.modifiedCount) {
          recipient.reminderPendingAt = now
          recipient.reminderAutomatic = true
        }
      }
      if (active) await queueRecipientReminders(transfer)
      else await Transfer.updateOne({ _id: transfer._id }, {
        $unset: { "emailsSharedWith.$[].reminderPendingAt": 1, "emailsSharedWith.$[].reminderDueAt": 1 },
      })
    } catch (err) {
      logError({ message: err.message }).forTransferId(transfer._id.toString())
    }
  }
  return transfers.length
}

export async function queueTransferExpiryNotifications() {
  const now = new Date()
  let queued = 0
  for (const expired of [true, false]) {
    const field = expired ? "expiryProcessedFor" : "expiryWarningFor"
    const filter = {
      finishedUploading: true,
      expiresAt: expired ? { $gt: new Date(0), $lte: now } : { $gt: now, $lte: new Date(now.getTime() + REMINDER_COOLDOWN_MS) },
      $expr: { $ne: [{ $ifNull: [`$${field}`, null] }, "$expiresAt"] },
    }
    if (!expired) Object.assign(filter, { transferRequest: null, "downloads.0": { $exists: false } })
    const transfers = await Transfer.find(filter).select({
      author: 1, brandProfile: 1, transferRequest: 1, name: 1, expiresAt: 1, uploadedAt: 1, createdAt: 1, downloads: { $slice: 1 },
      emailsSharedWith: 1, autoExtendedAt: 1,
    }).sort({ expiresAt: 1 }).limit(20).populate({ path: "author", populate: { path: "team" } }).populate("brandProfile")
    for (const transfer of transfers) {
      try {
        await queueExpiryNotification(transfer, expired)
        queued++
      } catch (err) {
        logError({ message: err.message }).forTransferId(transfer._id.toString())
      }
    }
  }
  return queued
}
