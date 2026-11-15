import { NextResponse } from "next/server"
import dbConnect from "@/lib/server/mongoose/db"
import { queuePendingTransferEmails } from "@/lib/server/mail/transferDelivery"
import { processEmailJobs } from "@/lib/server/mail/queue"
import { deliverQueuedEmail } from "@/lib/server/mail/mail"
import { queueTransferExpiryNotifications, queueTransferReminders } from "@/lib/server/mail/transferReminders"

// Caddy blocks /api/internal/* publicly. The worker calls this over the internal network.
export async function POST() {
  await dbConnect()
  const queued = await queuePendingTransferEmails() + await queueTransferReminders() + await queueTransferExpiryNotifications()
  const result = await processEmailJobs(deliverQueuedEmail)
  return NextResponse.json({ success: true, queued, ...result })
}
