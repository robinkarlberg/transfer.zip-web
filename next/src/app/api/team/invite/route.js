import { z } from "zod"
import { PLANS } from "@/lib/pricing"
import crypto from "crypto"
import { NextResponse } from "next/server"
import TeamInvite from "@/lib/server/mongoose/models/TeamInvite"
import User from "@/lib/server/mongoose/models/User"
import { sendTeamInvite } from "@/lib/server/mail/mail"
import { useServerAuth } from "@/lib/server/wrappers/auth"
import { userHasLiveStripeSubscription } from "@/lib/server/stripe"
import { confirmsSeatPreview, previewSeatPurchase, setSeatCount } from "@/lib/server/teamSeats"
import { logError } from "@/lib/server/errors"
import { ROLES } from "@/lib/roles"
import { logTeamEvent, TEAM_EVENT } from "@/lib/server/mongoose/helpers/teamEvents"

const inviteEmail = z.string().trim().toLowerCase().email()

/** @param {import("next/server").NextRequest} req */
export async function POST(req) {
  const auth = await useServerAuth()
  if (!auth || !auth.user) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
  }

  if (auth.user.role !== ROLES.OWNER && auth.user.role !== ROLES.ADMIN) {
    return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
  }

  const body = await req.json()
  const address = inviteEmail.safeParse(body.email)
  if (!address.success) {
    return NextResponse.json({ success: false, message: "Enter a valid email address" }, { status: 400 })
  }
  const email = address.data
  const role = body.role === ROLES.ADMIN ? ROLES.ADMIN : ROLES.MEMBER
  const isOwner = auth.user.role === ROLES.OWNER
  if (!isOwner && (role === ROLES.ADMIN || body.purchase || body.autoPurchaseSeat)) {
    return NextResponse.json({ success: false, message: "Only the team owner can add admins or paid seats" }, { status: 403 })
  }

  const { team } = auth
  if (!team || !team.users.some(id => id.equals(auth.user._id))) {
    return NextResponse.json({ success: false, message: "Team not found" }, { status: 404 })
  }

  if (!team.isActive() || !team.seats) {
    return NextResponse.json({ success: false, message: "Team has no active seats" }, { status: 409 })
  }

  // Validate the invitee before a seat purchase.
  const existingUser = await User.findOne({ email: { $eq: email } })
  if (existingUser) {
    if (team.users.some(u => u.equals(existingUser._id))) {
      return NextResponse.json({ success: false, message: "User is already in this team" }, { status: 409 })
    }
    if (existingUser.team) {
      return NextResponse.json({ success: false, message: "User is already a member of another team" }, { status: 409 })
    }
    if (await userHasLiveStripeSubscription(existingUser)) {
      return NextResponse.json({ success: false, message: "User has an active subscription. They must cancel it before joining a team." }, { status: 409 })
    }
  }

  const existingInvite = await TeamInvite.findOne({ team: team._id, email })
  if (!isOwner && existingInvite?.role === ROLES.ADMIN) {
    return NextResponse.json({ success: false, message: "Only the team owner can manage admin invites" }, { status: 403 })
  }

  let seatsPurchased = 0
  if (!existingInvite) {
    const pendingCount = await TeamInvite.countDocuments({ team: team._id })
    const requiredSeats = team.users.length + pendingCount + 1
    if (requiredSeats > PLANS.teams.maxSeats) {
      return NextResponse.json({ success: false, message: "Team seat limit reached" }, { status: 409 })
    }
    if (requiredSeats > team.seats) {
      if (!isOwner || !body.previewIfNeeded) {
        return NextResponse.json({ success: false, message: "No seats available. Ask the owner to add seats or free up a seat.", code: "SEATS_FULL" }, { status: 409 })
      }
      seatsPurchased = requiredSeats - team.seats
      try {
        // A downgrade or another invitation may have changed the quote since the owner saw it.
        const preview = await previewSeatPurchase(team, seatsPurchased, body.purchase?.prorationDate)
        if (!confirmsSeatPreview(preview, body.purchase)) {
          return NextResponse.json({ success: true, preview })
        }
        await setSeatCount(team, requiredSeats, preview)
      } catch (err) {
        logError(err).forRoute("api/team/invite/POST")
        return NextResponse.json({ success: false, message: err.message }, { status: 402 })
      }
    }
  }

  const token = crypto.randomUUID()
  const fields = { email, role, token, invitedBy: auth.user._id, createdAt: new Date() }
  // Onboarding retries must never rotate a link that was already mailed.
  const invite = await TeamInvite.findOneAndUpdate(
    { team: team._id, email },
    body.onlyIfNew ? { $setOnInsert: fields } : { $set: fields },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  )
  if (invite.token !== token) {
    return NextResponse.json({ success: false, code: "INVITE_PENDING", message: "Invitation already pending" }, { status: 409 })
  }

  const baseUrl = process.env.SITE_URL
  const link = `${baseUrl}/invite/${token}`
  try {
    await sendTeamInvite(email, {
      language: auth.user.language,
      teamName: team.name,
      inviterName: auth.user.fullName || auth.user.email,
      link,
    })
  } catch (err) {
    // Release only this failed reservation, never a newer invite to the same address.
    if (!existingInvite) await TeamInvite.deleteOne({ _id: invite._id, token })
    logError(err).forRoute("api/team/invite/POST")
    return NextResponse.json({ success: false, message: err.message }, { status: 502 })
  }

  logTeamEvent({
    team,
    type: TEAM_EVENT.INVITE_SENT,
    actor: auth.user,
    data: { email, role, resent: !!existingInvite },
  })

  if (seatsPurchased > 0) {
    logTeamEvent({
      team,
      type: TEAM_EVENT.SEAT_PURCHASED,
      actor: auth.user,
      data: { count: seatsPurchased, reason: "invite", email },
    })
  }

  return NextResponse.json({ success: true, seatsPurchased })
}

export async function DELETE(req) {
  const auth = await useServerAuth()
  if (!auth || !auth.user) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
  }

  if (auth.user.role !== ROLES.OWNER && auth.user.role !== ROLES.ADMIN) {
    return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
  }

  const { team } = auth
  if (!team || !team.users.some(id => id.equals(auth.user._id))) {
    return NextResponse.json({ success: false, message: "Team not found" }, { status: 404 })
  }

  const { _id } = await req.json()

  const invite = await TeamInvite.findOne({ _id, team: team._id })
  if (!invite) {
    return NextResponse.json({ success: false, message: "Invite not found" }, { status: 404 })
  }

  if (auth.user.role !== ROLES.OWNER && invite.role === ROLES.ADMIN) {
    return NextResponse.json({ success: false, message: "Only the team owner can manage admin invites" }, { status: 403 })
  }

  await invite.deleteOne()

  logTeamEvent({
    team,
    type: TEAM_EVENT.INVITE_REVOKED,
    actor: auth.user,
    data: { email: invite.email },
  })

  return NextResponse.json({ success: true })
}
