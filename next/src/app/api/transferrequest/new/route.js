import { IS_SELFHOST } from "@/lib/isSelfHosted"
import { FREE_PLAN } from "@/lib/pricing"
import { getLanguage } from "@/lib/server/language"
import { sendTransferRequestShare } from "@/lib/server/mail/mail";
import TransferRequest from "@/lib/server/mongoose/models/TransferRequest";
import { findUsableBrandProfile } from "@/lib/server/mongoose/helpers/brandProfiles";
import { resp } from "@/lib/server/serverUtils";
import { useServerAuth } from "@/lib/server/wrappers/auth";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import SentEmail from "@/lib/server/mongoose/models/SentEmail";
import { countRecentEmails } from "@/lib/server/mail/quota";
import { EMAILS_PER_DAY_LIMIT, getMaxRecipientsForPlan } from "@/lib/getMaxRecipientsForPlan";
import { z } from "zod"

const requestSchema = z.object({
  name: z.string().trim().max(200).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  emails: z.array(z.string().email()).default([]),
  brandProfileId: z.string().optional().nullable(),
  requireIdentification: z.boolean().default(false),
})

/** @param {import("next/server").NextRequest} req */
export async function POST(req) {
  const auth = await useServerAuth()
  if (!auth) {
    return NextResponse.json(resp("Unauthorized"), { status: 401 })
  }
  const { user } = auth
  if (!IS_SELFHOST && user.getPlan() === FREE_PLAN.id) {
    return NextResponse.json(resp("Subscription required"), { status: 401 })
  }

  const parsed = requestSchema.safeParse(await req.json())
  if (!parsed.success) {
    return NextResponse.json(resp(parsed.error.issues[0].message), { status: 400 })
  }
  const { name, description, emails, brandProfileId, requireIdentification } = parsed.data

  let brandProfile
  if (brandProfileId) {
    if (!mongoose.Types.ObjectId.isValid(brandProfileId)) {
      return NextResponse.json(resp("invalid brandProfileId"), { status: 400 })
    }
    brandProfile = await findUsableBrandProfile(user, brandProfileId)
    if (!brandProfile) {
      return NextResponse.json(resp("brand profile not found"), { status: 404 })
    }
  }

  const transferRequest = new TransferRequest({
    language: user.language || await getLanguage(),
    author: user._id,
    // Tag with the author's current team (if any) so the request surfaces
    // in that team's admin view. Mirrors how Transfer.team is set, except
    // here we always tag - there is no "uploading to someone else's request"
    // edge case for a request itself.
    team: user.team ? user.team._id : undefined,
    name,
    description,
    requireIdentification,
    brandProfile: brandProfile ? brandProfile._id : undefined,
  })

  if (emails.length > getMaxRecipientsForPlan(user.getPlan())) {
    return NextResponse.json(resp("too many recipients"), { status: 400 })
  }
  if (emails.length && (await countRecentEmails(user.email)) + emails.length > EMAILS_PER_DAY_LIMIT) {
    return NextResponse.json(resp("You have sent too many emails today, please contact support."), { status: 429 })
  }

  // Every emailed link must work even if delivery to a later recipient fails.
  await transferRequest.save()
  if (emails.length) {
    const link = await transferRequest.getUploadLink()
    for (const email of emails) {
      await SentEmail.create({ userEmail: user.email, to: [email] })
      await sendTransferRequestShare(email, {
        language: transferRequest.language, name, description, link,
        brand: brandProfile ? brandProfile.toJsonAsClient() : undefined,
      })
      transferRequest.addSharedEmail(email)
      await transferRequest.save()
    }
  }

  if (brandProfile) {
    brandProfile.lastUsed = new Date()
    await brandProfile.save()
  }

  return NextResponse.json(resp({ transferRequest: await transferRequest.toJsonAsOwner() }))
}
