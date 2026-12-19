import "server-only"
import Team from "../models/Team"
import TeamInvite from "../models/TeamInvite"
import User from "../models/User"
import { userHasLiveStripeSubscription } from "../../stripe"
import { PLANS } from "@/lib/pricing"
import { logTeamEvent, TEAM_EVENT } from "./teamEvents"
import { sendTeamInviteAccepted, sendTeamSeatCapacityReached } from "../../mail/mail"
import { logError } from "../../errors"
import { ROLES } from "@/lib/roles"

export class InviteRedemptionError extends Error {
  constructor(message, { status = 409, code } = {}) {
    super(message)
    this.name = "InviteRedemptionError"
    this.status = status
    this.code = code
  }
}

/**
 * @param {import("../models/TeamInvite").default} invite
 * @param {import("../models/User").default} user
 */
export async function redeemTeamInviteForUser(invite, user) {
  const team = await Team.findById(invite.team)
  if (!team) {
    throw new InviteRedemptionError("Team not found", { status: 404 })
  }

  if (team.users.some(u => u.equals(user._id))) {
    throw new InviteRedemptionError("You are already in this team")
  }
  if (user.team) {
    throw new InviteRedemptionError("You are already a member of another team")
  }
  if (await userHasLiveStripeSubscription(user)) {
    throw new InviteRedemptionError(
      "You have an active subscription. Cancel it before joining a team."
    )
  }

  // Acceptance consumes an existing paid seat. Two simultaneous acceptances can only claim it once.
  const joined = await Team.findOneAndUpdate({
    _id: team._id,
    users: { $ne: user._id },
    planStatus: "active",
    seats: { $gt: 0 },
    $expr: { $lt: [{ $size: "$users" }, { $min: ["$seats", PLANS.teams.maxSeats] }] },
  }, { $push: { users: user._id } }, { new: true })
  if (!joined) {
    throw new InviteRedemptionError("No seats available. Ask the owner to add seats or free up a seat.")
  }

  try {
    const result = await User.updateOne({ _id: user._id, team: null }, { $set: { team: joined._id, role: invite.role } })
    if (!result.matchedCount) throw new InviteRedemptionError("You are already a member of another team")
  } catch (err) {
    await Team.updateOne({ _id: joined._id }, { $pull: { users: user._id } })
    throw err
  }

  user.team = joined._id
  user.role = invite.role
  await TeamInvite.deleteOne({ _id: invite._id, token: invite.token })

  logTeamEvent({
    team,
    type: TEAM_EVENT.INVITE_ACCEPTED,
    actor: user,
    data: { email: user.email, role: user.role },
  })

  const owner = await User.findOne({ _id: { $in: team.users }, role: ROLES.OWNER })
  if (owner) {
    const manageLink = `${process.env.SITE_URL}/app/admin/members`
    sendTeamInviteAccepted(owner.email, { language: owner.language,
      teamName: team.name,
      memberEmail: user.email,
      link: manageLink,
    }).catch(err => logError(err).forRoute("teamInvites.redeemTeamInviteForUser"))

    if (joined.users.length >= joined.seats) {
      sendTeamSeatCapacityReached(owner.email, { language: owner.language,
        teamName: team.name,
        seats: joined.seats,
        link: manageLink,
      }).catch(err => logError(err).forRoute("teamInvites.redeemTeamInviteForUser"))
    }
  }

  return { team: joined }
}
