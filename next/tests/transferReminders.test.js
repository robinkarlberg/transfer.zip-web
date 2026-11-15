import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import Transfer from "@/lib/server/mongoose/models/Transfer"
import User from "@/lib/server/mongoose/models/User"
import Team from "@/lib/server/mongoose/models/Team"
import { PLANS } from "@/lib/pricing"
import { AUTO_EXTENSION_MS } from "@/lib/transferNotifications"
import { sendTransferExpiry, sendTransferReminder } from "@/lib/server/mail/mail"
import { queueExpiryNotification, queueRecipientReminders, queueTransferReminders, shouldAutoExtend } from "@/lib/server/mail/transferReminders"

vi.mock("@/lib/server/mail/mail", () => ({ sendTransferExpiry: vi.fn(), sendTransferReminder: vi.fn() }))
vi.mock("@/lib/server/errors", () => ({ logError: vi.fn(() => ({ forTransferId: vi.fn() })) }))

const NOW = new Date("2026-10-14T12:00:00Z")
let transfer
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(NOW)
  transfer = new Transfer({
    name: "Artwork", language: "sv", finishedUploading: true,
    createdAt: new Date("2026-10-12T12:00:00Z"),
    expiresAt: new Date("2026-10-15T12:00:00Z"),
  })
  transfer.author = new User({ email: "sender@example.test", language: "sv" })
  vi.spyOn(Transfer, "updateOne").mockResolvedValue({ modifiedCount: 1 })
  vi.spyOn(transfer, "getDownloadLink").mockImplementation(async token => `https://transfer.example/files?recipient=${token}`)
  const query = { select: vi.fn().mockReturnThis(), sort: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), populate: vi.fn().mockReturnThis(), then: resolve => Promise.resolve([transfer]).then(resolve) }
  vi.spyOn(Transfer, "find").mockReturnValue(query)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

describe("durable recipient reminders", () => {
  it("preserves the recipient link, language, and sender quota", async () => {
    const recipient = transfer.addSharedEmail("recipient@example.test")
    recipient.reminderPendingAt = NOW
    await queueRecipientReminders(transfer)
    expect(sendTransferReminder).toHaveBeenCalledWith(recipient.email, expect.objectContaining({
      language: "sv", link: `https://transfer.example/files?recipient=${recipient.token}`,
      quotaEmail: transfer.author.email, reminderAt: NOW, expiresAt: transfer.expiresAt,
    }))
  })

  it("leaves a reminder pending when durable enqueue fails", async () => {
    transfer.addSharedEmail("recipient@example.test").reminderPendingAt = NOW
    sendTransferReminder.mockRejectedValueOnce(new Error("Queue unavailable"))
    await expect(queueRecipientReminders(transfer)).rejects.toThrow("Queue unavailable")
    expect(Transfer.updateOne).not.toHaveBeenCalled()
  })

  it("reuses the same key if clearing the pending marker fails", async () => {
    transfer.addSharedEmail("recipient@example.test").reminderPendingAt = NOW
    Transfer.updateOne.mockRejectedValueOnce(new Error("Connection lost"))
    await expect(queueRecipientReminders(transfer)).rejects.toThrow("Connection lost")
    await queueRecipientReminders(transfer)
    expect(sendTransferReminder.mock.calls[1]).toEqual(sendTransferReminder.mock.calls[0])
  })

  it("queues a due automatic reminder once using an atomic claim", async () => {
    const recipient = transfer.addSharedEmail("recipient@example.test")
    recipient.reminderDueAt = NOW
    await queueTransferReminders()
    expect(sendTransferReminder).toHaveBeenCalledOnce()
    expect(sendTransferReminder.mock.calls[0][1].automatic).toBe(true)
  })

  it("does not enqueue when another processor or manual request claimed the reminder", async () => {
    transfer.addSharedEmail("recipient@example.test").reminderDueAt = NOW
    Transfer.updateOne.mockResolvedValueOnce({ modifiedCount: 0 })
    await queueTransferReminders()
    expect(sendTransferReminder).not.toHaveBeenCalled()
  })

  it.each(["downloaded", "manually-reminded", "opted-out", "expired"])("skips automatic reminders for %s transfers", async reason => {
    const recipient = transfer.addSharedEmail("recipient@example.test")
    recipient.reminderDueAt = NOW
    if (reason === "downloaded") recipient.downloadedAt = NOW
    if (reason === "manually-reminded") recipient.lastReminderAt = NOW
    if (reason === "opted-out") transfer.author.notificationSettings.recipientReminders = false
    if (reason === "expired") transfer.expiresAt = NOW
    await queueTransferReminders()
    expect(sendTransferReminder).not.toHaveBeenCalled()
  })
})

describe("creator expiry notices", () => {
  it("queues the warning with a dashboard action and the correct due time", async () => {
    await queueExpiryNotification(transfer, false)
    expect(sendTransferExpiry).toHaveBeenCalledWith(transfer.author.email, expect.objectContaining({
      expired: false, nextAttemptAt: NOW, link: expect.stringContaining(`/app/sent/${transfer._id}`),
    }))
  })

  it("waits until halfway through a short transfer before warning the creator", async () => {
    transfer.createdAt = NOW
    transfer.uploadedAt = NOW
    transfer.expiresAt = new Date("2026-10-15T00:00:00Z")
    await queueExpiryNotification(transfer, false)
    expect(sendTransferExpiry.mock.calls[0][1].nextAttemptAt).toEqual(new Date("2026-10-14T18:00:00Z"))
  })

  it("links the expired notice to the sent list, not a deleted transfer", async () => {
    await queueExpiryNotification(transfer, true)
    expect(sendTransferExpiry.mock.calls[0][1].link).toMatch(/\/app\/sent$/)
    expect(Transfer.updateOne).toHaveBeenCalledWith(expect.anything(), { $set: { expiryProcessedFor: transfer.expiresAt } })
  })

  it("does not release a transfer for cleanup until its notice is durable", async () => {
    sendTransferExpiry.mockRejectedValueOnce(new Error("Queue unavailable"))
    await expect(queueExpiryNotification(transfer, true)).rejects.toThrow("Queue unavailable")
    expect(Transfer.updateOne).not.toHaveBeenCalled()
  })

  it.each(["downloaded", "opted-out", "request", "deleted-author"])("permits cleanup without an email for %s transfers", async reason => {
    if (reason === "downloaded") transfer.downloads.push({ time: NOW })
    if (reason === "opted-out") transfer.author.notificationSettings.expiredWithoutDownloads = false
    if (reason === "request") transfer.transferRequest = "000000000000000000000002"
    if (reason === "deleted-author") transfer.author = null
    await queueExpiryNotification(transfer, true)
    expect(sendTransferExpiry).not.toHaveBeenCalled()
    expect(Transfer.updateOne).toHaveBeenCalledWith(expect.anything(), { $set: { expiryProcessedFor: transfer.expiresAt } })
  })
})

describe("automatic extension of emailed transfers", () => {
  let waiting
  beforeEach(() => {
    transfer.expiresAt = NOW
    transfer.author = new User({ email: "sender@example.test", plan: PLANS.starter.id, planStatus: "active" })
    transfer.addSharedEmail("done@example.test").downloadedAt = NOW
    waiting = transfer.addSharedEmail("waiting@example.test")
  })

  it("adds 30 days at the same link instead of expiring while a recipient has not downloaded", async () => {
    await queueExpiryNotification(transfer, true)
    expect(Transfer.updateOne).toHaveBeenCalledExactlyOnceWith(
      { _id: transfer._id, expiresAt: NOW, autoExtendedAt: null },
      { $set: { expiresAt: new Date(NOW.getTime() + AUTO_EXTENSION_MS), autoExtendedAt: NOW } },
    )
    expect(sendTransferExpiry).not.toHaveBeenCalled()
  })

  it("does not warn the creator about an expiry that will be extended", async () => {
    transfer.expiresAt = new Date("2026-10-15T12:00:00Z")
    await queueExpiryNotification(transfer, false)
    expect(sendTransferExpiry).not.toHaveBeenCalled()
    expect(Transfer.updateOne).toHaveBeenCalledWith(expect.anything(), { $set: { expiryWarningFor: transfer.expiresAt } })
  })

  it("warns the creator before the final expiry of an extended transfer", async () => {
    transfer.emailsSharedWith[0].downloadedAt = undefined
    transfer.autoExtendedAt = new Date("2026-09-14T12:00:00Z")
    transfer.expiresAt = new Date("2026-10-15T12:00:00Z")
    await queueExpiryNotification(transfer, false)
    expect(sendTransferExpiry).toHaveBeenCalledWith(transfer.author.email, expect.objectContaining({ expired: false }))
  })

  it("follows the team plan for team members", () => {
    transfer.author = new User({ email: "member@example.test" })
    transfer.author.team = new Team({ plan: PLANS.teams.id, planStatus: "active" })
    expect(shouldAutoExtend(transfer)).toBe(true)
    transfer.author.team.planStatus = "inactive"
    expect(shouldAutoExtend(transfer)).toBe(false)
  })

  it.each(["everyone-downloaded", "already-extended", "opted-out", "unpaid", "link-only", "untracked-legacy", "request", "deleted-author"])(
    "lets a %s transfer expire", async reason => {
      if (reason === "everyone-downloaded") waiting.downloadedAt = NOW
      if (reason === "already-extended") transfer.autoExtendedAt = new Date("2026-09-14T12:00:00Z")
      if (reason === "opted-out") transfer.author.notificationSettings.autoExtend = false
      if (reason === "unpaid") transfer.author.planStatus = "inactive"
      if (reason === "link-only") transfer.emailsSharedWith = []
      if (reason === "untracked-legacy") transfer.emailsSharedWith = [{ email: "old@example.test" }]
      if (reason === "request") transfer.transferRequest = "000000000000000000000002"
      if (reason === "deleted-author") transfer.author = null
      expect(shouldAutoExtend(transfer)).toBe(false)
      await queueExpiryNotification(transfer, true)
      expect(Transfer.updateOne).toHaveBeenCalledExactlyOnceWith(expect.anything(), { $set: { expiryProcessedFor: NOW } })
    },
  )
})
