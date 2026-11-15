import { describe, expect, it } from "vitest"
import { expiryWarningAt, formatEmailExpiry, recipientReminderAt } from "@/lib/transferNotifications"
import { notificationPreference, transferEmailAction } from "@/lib/server/mail/transferEmailPolicy"

const SENT = new Date("2026-10-14T12:00:00Z")
const HOUR = 60 * 60 * 1000
const later = hours => new Date(SENT.getTime() + hours * HOUR)

describe("transfer notification timing", () => {
  it.each([[365 * 24, 48], [7 * 24, 48], [4 * 24, 48], [2 * 24, 24], [12, 6], [1, 0.5]])(
    "reminds a recipient of a %s-hour transfer after %s hours", (lifetime, delay) => {
      expect(recipientReminderAt(SENT, later(lifetime))).toEqual(later(delay))
    },
  )

  it("reminds after two days when there is no expiry", () => {
    expect(recipientReminderAt(SENT, null)).toEqual(later(48))
  })

  it.each([[365 * 24, 364 * 24], [7 * 24, 6 * 24], [48, 24], [24, 12], [12, 6]])(
    "warns the creator of a %s-hour transfer after %s hours", (lifetime, delay) => {
      expect(expiryWarningAt(SENT, later(lifetime))).toEqual(later(delay))
    },
  )

  it("includes an unambiguous expiry time in both languages", () => {
    for (const language of ["en", "sv"]) {
      expect(formatEmailExpiry(SENT, language)).toContain("2026")
      expect(formatEmailExpiry(SENT, language)).toContain("12:00:00 UTC")
    }
  })
})

describe("queued notification eligibility", () => {
  const expiresAt = later(72)
  const recipient = { token: "recipient", lastReminderAt: SENT }
  const transfer = { author: "owner", finishedUploading: true, expiresAt, downloads: [], emailsSharedWith: [recipient] }
  const reminder = { kind: "transfer-reminder", recipientToken: "recipient", reminderAt: SENT, transferExpiresAt: expiresAt }
  const warning = { kind: "expiry-warning", transferExpiresAt: expiresAt }

  it("sends a reminder for a viewed transfer that has not been downloaded", () => {
    expect(transferEmailAction(reminder, { ...transfer, emailsSharedWith: [{ ...recipient, viewedAt: SENT }] }, SENT)).toBe("deliver")
  })

  it("cancels a recipient reminder when a download happens while it is queued", () => {
    expect(transferEmailAction(reminder, { ...transfer, emailsSharedWith: [{ ...recipient, downloadedAt: SENT }] }, SENT)).toBe("cancel")
  })

  it("cancels the creator warning after any recorded download", () => {
    expect(transferEmailAction(warning, { ...transfer, downloads: [{ time: SENT }] }, SENT)).toBe("cancel")
  })

  it("cancels a warning for an expiry that has changed", () => {
    expect(transferEmailAction(warning, { ...transfer, expiresAt: later(365 * 24) }, SENT)).toBe("cancel")
  })

  it("refreshes an unattempted reminder's expiry, but never changes a provider retry payload", () => {
    const extended = { ...transfer, expiresAt: later(365 * 24) }
    expect(transferEmailAction(reminder, extended, SENT)).toBe("refresh")
    expect(transferEmailAction({ ...reminder, firstAttemptAt: SENT }, extended, SENT)).toBe("cancel")
  })

  it("supports reminders without an expiry", () => {
    expect(transferEmailAction({ ...reminder, transferExpiresAt: undefined }, { ...transfer, expiresAt: undefined }, SENT)).toBe("deliver")
  })

  it("cancels an older reminder superseded by a newer manual request", () => {
    expect(transferEmailAction(reminder, { ...transfer, emailsSharedWith: [{ ...recipient, lastReminderAt: later(25) }] }, later(25))).toBe("cancel")
  })

  it.each([reminder, warning, {}])("cancels ordinary emails after expiry or deletion", job => {
    expect(transferEmailAction(job, transfer, later(73))).toBe("cancel")
    expect(transferEmailAction(job, null, SENT)).toBe("cancel")
  })

  it("lets a queued expired notice survive cleanup", () => {
    const expired = { kind: "expired", transferExpiresAt: expiresAt }
    expect(transferEmailAction(expired, transfer, later(73))).toBe("deliver")
    expect(transferEmailAction(expired, null, later(73))).toBe("deliver")
    expect(transferEmailAction(expired, { ...transfer, expiresAt: later(365 * 24) }, later(73))).toBe("cancel")
    expect(transferEmailAction(expired, { ...transfer, downloads: [{ time: SENT }] }, later(73))).toBe("cancel")
  })

  it("does not notify a previous owner after reassignment", () => {
    expect(transferEmailAction({ ...warning, notificationUser: "former-owner" }, transfer, SENT)).toBe("cancel")
  })

  it("uses separate preferences and still allows explicitly requested manual reminders", () => {
    expect(notificationPreference(warning)).toBe("expiryWarnings")
    expect(notificationPreference({ kind: "expired" })).toBe("expiredWithoutDownloads")
    expect(notificationPreference({ ...reminder, automatic: true })).toBe("recipientReminders")
    expect(notificationPreference({ ...reminder, automatic: false })).toBeNull()
  })
})
