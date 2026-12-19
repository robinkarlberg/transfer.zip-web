import { beforeEach, describe, expect, it, vi } from "vitest"
import { DELETE as revoke, POST as invite } from "@/app/api/team/invite/route"
import { POST as preview } from "@/app/api/team/seats/preview/route"
import { PUT as seats } from "@/app/api/team/seats/route"
import { PUT as extend } from "@/app/api/team/transfers/[transferId]/route"
import { redeemTeamInviteForUser } from "@/lib/server/mongoose/helpers/teamInvites"
import * as mail from "@/lib/server/mail/mail"
import TeamInvite from "@/lib/server/mongoose/models/TeamInvite"
import Team from "@/lib/server/mongoose/models/Team"
import Transfer from "@/lib/server/mongoose/models/Transfer"
import User from "@/lib/server/mongoose/models/User"
import { PLANS } from "@/lib/pricing"
import { ROLES } from "@/lib/roles"
import { call, createTeam, createUser, DAY, outbox, reload, sendTransfer, setFields, signIn } from "./helpers"

const stripe = vi.hoisted(() => ({
  subscriptions: { list: vi.fn(), update: vi.fn() },
  invoices: { createPreview: vi.fn() },
}))
vi.mock("@/lib/server/stripe", () => ({
  getStripe: () => stripe,
  userHasLiveStripeSubscription: async () => false,
}))

async function studio(memberCount, paidSeats) {
  const { team, owner, members } = await createTeam(ROLES.ADMIN, ...Array(memberCount - 2).fill(ROLES.MEMBER))
  await setFields(Team, team.id, { seats: paidSeats, stripe_customer_id: "cus_studio" })
  await signIn(owner)
  return { team, owner, admin: members[0] }
}

function stripeSeats(quantity) {
  stripe.subscriptions.list.mockResolvedValue({ data: [{
    status: "active", id: "sub_studio",
    items: { data: [{ id: "item", quantity, price: { recurring: { interval: "month" }, unit_amount: 1500 } }] },
  }] })
  stripe.invoices.createPreview.mockResolvedValue({ amount_due: 1200, total: 1200, currency: "usd" })
}

const send = fields => call(invite, { body: { email: "new@example.test", previewIfNeeded: true, ...fields } })

describe("team invitations and paid seats", () => {
  beforeEach(() => vi.clearAllMocks())

  it("preserves the original onboarding invitation on retry but allows an explicit admin resend", async () => {
    const { team } = await studio(2, 3)
    const fields = { onlyIfNew: true, previewIfNeeded: false, role: ROLES.ADMIN }
    expect((await send(fields)).status).toBe(200)
    const original = await TeamInvite.findOne({ team: team.id })
    const retry = await send({ ...fields, email: " NEW@example.test ", role: ROLES.MEMBER })
    expect(retry).toMatchObject({ status: 409, body: { code: "INVITE_PENDING" } })
    expect(await TeamInvite.findById(original.id)).toMatchObject({ token: original.token, role: ROLES.ADMIN })
    expect(outbox).toHaveLength(1)
    expect((await send({ role: ROLES.ADMIN })).status).toBe(200)
    expect((await TeamInvite.findById(original.id)).token).not.toBe(original.token)
    expect(outbox).toHaveLength(2)
    expect(stripe.subscriptions.list).not.toHaveBeenCalled()
  })

  it("frees the failed invitation's seat and only mails the retry to that recipient", async () => {
    const { team } = await studio(2, 4)
    const fields = { onlyIfNew: true, previewIfNeeded: false }
    await send(fields)
    const first = await TeamInvite.findOne({ team: team.id })
    const next = { ...fields, email: "second@example.test" }
    const failure = vi.spyOn(mail, "sendTeamInvite").mockRejectedValueOnce(new Error("Delivery failed"))
    try {
      expect(await send(next)).toMatchObject({ status: 502, body: { message: "Delivery failed" } })
    } finally {
      failure.mockRestore()
    }
    expect(await TeamInvite.countDocuments({ team: team.id })).toBe(1)
    expect((await send(next)).status).toBe(200)
    expect((await TeamInvite.findById(first.id)).token).toBe(first.token)
    expect(outbox.map(message => message.to)).toEqual([first.email, next.email])
    expect(await TeamInvite.countDocuments({ team: team.id })).toBe(2)
    expect(stripe.subscriptions.list).not.toHaveBeenCalled()
  })

  it("validates the address, current membership and paid seats before quoting", async () => {
    const { owner, team } = await studio(2, 2)
    expect((await send({ email: "broken" })).status).toBe(400)
    await Team.collection.updateOne({ _id: team._id }, { $unset: { seats: 1 } })
    expect((await send()).status).toBe(409)
    await Team.updateOne({ _id: team.id }, { $set: { seats: 3, planStatus: "inactive" } })
    expect((await send()).status).toBe(409)
    await User.updateOne({ _id: owner.id }, { $unset: { team: 1 } })
    expect((await send()).status).toBe(404)
    expect(stripe.subscriptions.list).not.toHaveBeenCalled()
    expect(outbox).toHaveLength(0)
  })

  it("releases the reserved seat if another team received the acceptance first", async () => {
    const { team } = await studio(2, 3)
    const user = await createUser()
    await send({ email: user.email })
    const pending = await TeamInvite.findOne({ team: team.id })
    const other = await createTeam()
    await User.updateOne({ _id: user.id }, { $set: { team: other.team.id } })
    await expect(redeemTeamInviteForUser(pending, user)).rejects.toMatchObject({ status: 409 })
    expect((await User.findById(user.id)).team.toString()).toBe(other.team.id)
    expect((await Team.findById(team.id)).users).toHaveLength(2)
  })

  it("only lets admins invite members within the paid capacity", async () => {
    const { team, admin } = await studio(2, 4)
    await send({ role: ROLES.ADMIN })
    const pending = await TeamInvite.findOne({ team: team.id })
    await signIn(admin)
    expect((await send({ role: ROLES.ADMIN })).status).toBe(403)
    expect((await send({ role: ROLES.MEMBER })).status).toBe(403)
    expect((await call(revoke, { method: "DELETE", body: { _id: pending.id } })).status).toBe(403)
    expect((await call(preview, { body: { count: 1 } })).status).toBe(403)
    expect((await call(seats, { method: "PUT", body: { seats: 5 } })).status).toBe(403)
    expect((await send({ email: "member@example.test" })).status).toBe(200)
    expect((await send({ email: "extra@example.test" })).status).toBe(409)
    expect((await send({ email: "extra@example.test", autoPurchaseSeat: true })).status).toBe(403)
    expect((await send({ email: "extra@example.test", purchase: { currentQuantity: 4, targetQuantity: 5 } })).status).toBe(403)
    expect(await TeamInvite.countDocuments({ team: team.id })).toBe(2)
    expect(stripe.subscriptions.list).not.toHaveBeenCalled()
  })

  it("quotes and buys all three missing seats after a downgrade, only after confirmation", async () => {
    const { team } = await studio(6, 4)
    stripeSeats(4)
    const quote = (await send()).body.preview
    expect(quote).toMatchObject({ currentQuantity: 4, targetQuantity: 7, additionalSeats: 3 })
    expect(stripe.invoices.createPreview).toHaveBeenCalledWith(expect.objectContaining({
      subscription_details: expect.objectContaining({ items: [{ id: "item", quantity: 7 }] }),
    }))
    expect(stripe.subscriptions.update).not.toHaveBeenCalled()
    expect(outbox).toHaveLength(0)
    expect((await send({ purchase: quote })).body.seatsPurchased).toBe(3)
    expect(stripe.subscriptions.update).toHaveBeenCalledWith("sub_studio", expect.objectContaining({
      items: [{ id: "item", quantity: 7 }], proration_date: quote.prorationDate,
    }))
    expect((await Team.findById(team.id)).seats).toBe(7)
    expect((await send()).body.seatsPurchased).toBe(0)
    expect(stripe.subscriptions.update).toHaveBeenCalledTimes(1)
    expect(await TeamInvite.countDocuments({ team: team.id })).toBe(1)
  })

  it("recalculates a stale quote without buying seats or sending an invite", async () => {
    const { team, owner } = await studio(2, 2)
    stripeSeats(2)
    const quote = (await send()).body.preview
    await TeamInvite.create({ team: team.id, invitedBy: owner.id, token: "pending", email: "pending@example.test" })
    const updated = (await send({ purchase: quote })).body.preview
    expect(updated.targetQuantity).toBe(4)
    stripeSeats(3)
    expect((await send({ purchase: updated })).status).toBe(402)
    expect(stripe.subscriptions.update).not.toHaveBeenCalled()
    expect(outbox).toHaveLength(0)
  })

  it("requires a fresh confirmation if the charge changes at the same quantity", async () => {
    await studio(2, 2)
    stripeSeats(2)
    const purchase = (await send()).body.preview
    stripe.invoices.createPreview.mockResolvedValue({ amount_due: 1400, total: 1400, currency: "usd" })
    expect((await send({ purchase })).body.preview.amountDue).toBe(1400)
    expect(stripe.subscriptions.update).not.toHaveBeenCalled()
    expect(outbox).toHaveLength(0)
  })

  it("uses the owner-approved preview in Manage seats, including the proration time", async () => {
    await studio(2, 2)
    stripeSeats(2)
    const change = purchase => call(seats, { method: "PUT", body: { seats: 4, currentSeats: 2, purchase } })
    const purchase = (await call(preview, { body: { count: 2 } })).body.preview
    expect((await change({ ...purchase, targetQuantity: 5 })).status).toBe(409)
    expect(stripe.subscriptions.update).not.toHaveBeenCalled()
    expect((await change(purchase)).status).toBe(200)
    expect(stripe.subscriptions.update).toHaveBeenCalledWith("sub_studio", expect.objectContaining({
      items: [{ id: "item", quantity: 4 }], proration_date: purchase.prorationDate, payment_behavior: "error_if_incomplete",
    }))
  })

  it("rejects a stale seat change instead of reducing a subscription that has grown", async () => {
    await studio(2, 6)
    const result = await call(seats, { method: "PUT", body: { seats: 5, currentSeats: 4 } })
    expect(result).toMatchObject({ status: 409, body: { code: "SEATS_CHANGED" } })
    expect(stripe.subscriptions.update).not.toHaveBeenCalled()
  })

  it("blocks seat 26 before Stripe is called", async () => {
    const max = PLANS.teams.maxSeats
    await studio(max, max)
    expect((await send({ purchase: { currentQuantity: max, targetQuantity: max + 1 } })).status).toBe(409)
    expect((await call(preview, { body: { count: 1 } })).status).toBe(400)
    expect((await call(seats, { method: "PUT", body: { seats: max + 1 } })).status).toBe(400)
    expect(stripe.subscriptions.list).not.toHaveBeenCalled()
  })

  it("keeps an invitation pending if no seat is left, then accepts it after seats are restored", async () => {
    const { team } = await studio(2, 3)
    const user = await createUser()
    await send({ email: user.email, role: ROLES.ADMIN })
    const pending = await TeamInvite.findOne({ team: team.id })
    await setFields(Team, team.id, { seats: 2 })
    await expect(redeemTeamInviteForUser(pending, user)).rejects.toMatchObject({ status: 409 })
    expect((await User.findById(user.id)).team).toBeFalsy()
    expect(await TeamInvite.findById(pending.id)).toBeTruthy()
    await setFields(Team, team.id, { seats: 3 })
    await redeemTeamInviteForUser(pending, user)
    expect((await User.findById(user.id)).role).toBe(ROLES.ADMIN)
    expect((await Team.findById(team.id)).users).toHaveLength(3)
    expect(stripe.subscriptions.list).not.toHaveBeenCalled()
  })
})

it("an owner can extend a live transfer but cannot undo an automatic extension", async () => {
  const { owner, admin } = await studio(2, 2)
  const transfer = await sendTransfer(admin)
  await signIn(owner)
  const now = Date.now()
  const change = days => call(extend, {
    method: "PUT", params: { transferId: transfer.id }, body: { expiresAt: new Date(now + days * DAY) },
  })
  expect((await change(14)).status).toBe(200)
  expect((await change(10)).status).toBe(409)
  const expiresAt = new Date(Date.now() + 29 * DAY)
  await setFields(Transfer, transfer.id, { expiresAt, createdAt: new Date(now - 350 * DAY), autoExtendedAt: new Date() })
  expect((await change(15)).status).toBe(409)
  expect((await reload(transfer)).expiresAt).toEqual(expiresAt)
})
