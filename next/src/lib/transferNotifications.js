export const REMINDER_COOLDOWN_MS = 24 * 60 * 60 * 1000
export const AUTOMATIC_REMINDER_DELAY_MS = 2 * REMINDER_COOLDOWN_MS
export const AUTO_EXTENSION_MS = 30 * 24 * 60 * 60 * 1000

/** @param {Date} sentAt @param {Date | null} expiresAt */
export function recipientReminderAt(sentAt, expiresAt) {
  const delay = expiresAt
    ? Math.min(AUTOMATIC_REMINDER_DELAY_MS, (expiresAt - sentAt) / 2)
    : AUTOMATIC_REMINDER_DELAY_MS
  return new Date(sentAt.getTime() + delay)
}

/** @param {Date} uploadedAt @param {Date} expiresAt */
export function expiryWarningAt(uploadedAt, expiresAt) {
  return new Date(expiresAt.getTime() - Math.min(REMINDER_COOLDOWN_MS, (expiresAt - uploadedAt) / 2))
}

/** @param {Date} expiresAt */
export function formatEmailExpiry(expiresAt, language) {
  return new Intl.DateTimeFormat(language === "sv" ? "sv-SE" : "en-GB", {
    dateStyle: "long", timeStyle: "long", timeZone: "UTC",
  }).format(expiresAt)
}
