import crypto from "node:crypto"
import { NextResponse } from "next/server"
import { z } from "zod"
import Transfer from "@/lib/server/mongoose/models/Transfer"
import { useServerAuth } from "@/lib/server/wrappers/auth"
import { resp } from "@/lib/server/serverUtils"
import { REMINDER_COOLDOWN_MS } from "@/lib/transferNotifications"

const schema = z.object({ email: z.string().trim().toLowerCase().email() })
const idSchema = z.string().regex(/^[a-f\d]{24}$/i)

/** @param {import("next/server").NextRequest} req */
export async function POST(req, { params }) {
  const auth = await useServerAuth()
  if (!auth) return NextResponse.json(resp("Unauthorized"), { status: 401 })
  const { transferId } = await params
  const parsed = schema.safeParse(await req.json())
  if (!idSchema.safeParse(transferId).success || !parsed.success) {
    return NextResponse.json(resp("Invalid reminder request"), { status: 400 })
  }
  const transfer = await Transfer.findOne({ _id: transferId, author: auth.user._id, transferRequest: null })
    .select("finishedUploading expiresAt emailsSharedWith")
  if (!transfer) return NextResponse.json(resp("transfer not found"), { status: 404 })
  const now = new Date()
  if (!transfer.finishedUploading || (transfer.expiresAt && transfer.expiresAt <= now)) {
    return NextResponse.json(resp("This transfer is not available for download"), { status: 409 })
  }
  const recipient = transfer.emailsSharedWith.find(entry => entry.email.toLowerCase() === parsed.data.email)
  if (!recipient) return NextResponse.json(resp("Recipient not found"), { status: 404 })
  if (recipient.downloadedAt) return NextResponse.json(resp("This recipient has already downloaded"), { status: 409 })
  if (recipient.emailPending) return NextResponse.json(resp("The original email is still queued"), { status: 409 })

  const cutoff = new Date(now.getTime() - REMINDER_COOLDOWN_MS)
  const claim = await Transfer.updateOne({
    _id: transfer._id, author: auth.user._id, finishedUploading: true,
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    emailsSharedWith: { $elemMatch: {
      email: recipient.email, downloadedAt: null, emailPending: { $ne: true }, reminderPendingAt: null,
      $and: [
        { $or: [{ lastReminderAt: null }, { lastReminderAt: { $lte: cutoff } }] },
        { $or: [{ lastReminderSentAt: null }, { lastReminderSentAt: { $lte: cutoff } }] },
      ],
    } },
  }, {
    $set: {
      "emailsSharedWith.$.token": recipient.token || crypto.randomUUID(),
      "emailsSharedWith.$.reminderPendingAt": now,
      "emailsSharedWith.$.lastReminderAt": now,
      "emailsSharedWith.$.reminderAutomatic": false,
    },
    $unset: { "emailsSharedWith.$.reminderDueAt": 1 },
  })
  if (!claim.modifiedCount) {
    return NextResponse.json(resp("A reminder is already queued or was sent in the last 24 hours"), { status: 409 })
  }
  return NextResponse.json(resp({}))
}
