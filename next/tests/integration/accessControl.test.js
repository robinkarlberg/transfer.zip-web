import { beforeAll, describe, expect, it, vi } from "vitest"
import { POST as createTransfer } from "@/app/api/transfer/new/route"
import { GET as getTransfer, PUT as updateTransfer } from "@/app/api/transfer/[transferId]/route"
import { POST as deleteTransfer } from "@/app/api/transfer/[transferId]/delete/route"
import { POST as remind } from "@/app/api/transfer/[transferId]/remind/route"
import { POST as sendByEmail } from "@/app/api/transfer/[transferId]/sendbyemail/route"
import { PUT as updateSettings } from "@/app/api/user/settings/route"
import { GET as teamTransfers } from "@/app/api/team/transfers/route"
import { POST as teamDeleteTransfer } from "@/app/api/team/transfers/[transferId]/delete/route"
import { GET as teamEvents } from "@/app/api/team/events/route"
import { DELETE as removeMember, PUT as changeRole } from "@/app/api/team/users/[userId]/route"
import Session from "@/lib/server/mongoose/models/Session"
import TeamEvent, { TEAM_EVENT } from "@/lib/server/mongoose/models/TeamEvent"
import User from "@/lib/server/mongoose/models/User"
import { workerTransferDelete } from "@/lib/server/workerApi"
import { PLANS } from "@/lib/pricing"
import { ROLES } from "@/lib/roles"
import { call, createTeam, createUser, DAY, file, mailTo, reload, sendTransfer, signIn, signOut } from "./helpers"

const newTransfer = fields => call(createTransfer, { body: { name: "Files", expiresInDays: 7, files: [file()], ...fields } })

describe("plan gates on stored transfers", () => {
  it("requires a signed-in subscriber", async () => {
    expect(await newTransfer()).toMatchObject({ status: 401, body: { success: false } })
    await signIn(await createUser({ plan: "free", planStatus: "inactive" }))
    expect(await newTransfer()).toMatchObject({ status: 401, body: { message: "Subscription required" } })
    await signIn(await createUser({ plan: PLANS.starter.id, planStatus: "past_due" }))
    expect(await newTransfer()).toMatchObject({ status: 401 })
  })

  it("enforces storage and recipient limits on initial sends", async () => {
    const addresses = n => Array.from({ length: n }, (_, i) => `user${i}@client.test`)
    await signIn(await createUser({ plan: PLANS.starter.id }))
    expect((await newTransfer({ files: [file("big", 200e9 + 1)] })).status).toBe(409)
    expect((await newTransfer({ files: [file("negative", -1)] })).status).toBe(400)
    expect((await newTransfer({ emails: addresses(11) })).status).toBe(400)
    expect((await newTransfer({ files: [file("big", 200e9)], emails: addresses(10) })).status).toBe(200)
    expect((await newTransfer()).status).toBe(409)
    await signIn(await createUser({ plan: PLANS.pro.id }))
    expect((await newTransfer({ emails: addresses(31) })).status).toBe(400)
    expect((await newTransfer({ emails: addresses(30) })).status).toBe(200)
  })

  it("caps the expiry at the plan limit, at creation and on later edits", async () => {
    const starter = await createUser({ plan: PLANS.starter.id })
    await signIn(starter)
    expect(await newTransfer({ expiresInDays: 30 })).toMatchObject({ status: 401, body: { message: expect.stringContaining("expiration") } })
    const { body: { transfer } } = await newTransfer({ expiresInDays: 14 })
    const edited = await call(updateTransfer, {
      method: "PUT", params: { transferId: transfer.id }, body: { expiresAt: new Date(Date.now() + 20 * DAY) },
    })
    expect(edited.status).toBe(200)
    expect((await reload(transfer)).expiresAt).toEqual(new Date(transfer.expiresAt))

    await signIn(await createUser({ plan: PLANS.pro.id }))
    expect((await newTransfer({ expiresInDays: 365 })).status).toBe(200)
  })
})

describe("a transfer is private to its sender", () => {
  let owner, transfer
  const attempts = () => {
    const params = { transferId: transfer.id }
    return [
      ["read", () => call(getTransfer, { method: "GET", params })],
      ["rename", () => call(updateTransfer, { method: "PUT", params, body: { name: "Hijacked" } })],
      ["forward", () => call(sendByEmail, { params, body: { emails: ["attacker@example.test"] } })],
      ["remind", () => call(remind, { params, body: { email: "client@example.test" } })],
      ["delete", () => call(deleteTransfer, { params })],
    ]
  }

  beforeAll(async () => {
    owner = await createUser()
    transfer = await sendTransfer(owner, { name: "Contract", emails: ["client@example.test"] })
  })

  it("rejects every operation without a session", async () => {
    signOut()
    for (const [name, attempt] of attempts()) expect((await attempt()).status, name).toBe(401)
  })

  it("hides the transfer from another subscriber and leaves it untouched", async () => {
    await signIn(await createUser())
    for (const [name, attempt] of attempts()) expect((await attempt()).status, name).toBe(404)
    const stored = await reload(transfer)
    expect(stored.name).toBe("Contract")
    expect(stored.emailsSharedWith.map(entry => entry.email)).toEqual(["client@example.test"])
    expect(workerTransferDelete).not.toHaveBeenCalled()
  })

  it("lets the sender delete it, from the database and the storage node", async () => {
    await signIn(owner)
    expect((await call(deleteTransfer, { params: { transferId: transfer.id } })).status).toBe(200)
    expect(await reload(transfer)).toBeNull()
    expect(workerTransferDelete).toHaveBeenCalledWith("http://node.test", transfer.id)
  })
})

describe("account settings", () => {
  it("saves only known boolean notification settings, for the signed-in user only", async () => {
    const user = await createUser()
    const bystander = await createUser()
    const put = notificationSettings => call(updateSettings, { method: "PUT", body: { notificationSettings } })

    signOut()
    expect((await put({ autoExtend: false })).status).toBe(401)

    await signIn(user)
    expect((await put({ autoExtend: "no" })).status).toBe(400)
    expect((await put({ autoExtend: false, recipientReminders: false, plan: PLANS.pro.id, role: ROLES.OWNER })).status).toBe(200)

    const saved = (await User.findById(user._id)).toJsonAsClient().notificationSettings
    expect(saved).toMatchObject({ autoExtend: false, recipientReminders: false, transferDownloaded: true, expiryWarnings: true })
    expect(saved).not.toHaveProperty("plan")
    expect((await User.findById(bystander._id)).notificationSettings.autoExtend).toBe(true)
  })
})

describe("team roles", () => {
  let team, owner, admin, member, transfer
  const asUser = async (user, handler, options) => {
    await signIn(user)
    return call(handler, options)
  }

  beforeAll(async () => {
    ({ team, owner, members: [admin, member] } = await createTeam(ROLES.ADMIN, ROLES.MEMBER))
    transfer = await sendTransfer(await User.findById(member._id).populate("team"), { name: "Member work", emails: ["client@example.test"] })
  })

  it("keeps members out of the admin views", async () => {
    expect((await asUser(member, teamTransfers, { method: "GET" })).status).toBe(403)
    expect((await asUser(member, teamEvents, { method: "GET", path: "/api/team/events" })).status).toBe(403)
  })

  it("shows admins every team transfer without the member's recipients or password", async () => {
    const { status, body } = await asUser(admin, teamTransfers, { method: "GET" })
    expect(status).toBe(200)
    expect(body.transfers).toHaveLength(1)
    expect(body.transfers[0]).toMatchObject({ id: transfer.id, name: "Member work", author: { email: member.email } })
    expect(body.transfers[0]).not.toHaveProperty("emailsSharedWith")
    expect(body.transfers[0]).not.toHaveProperty("password")
  })

  it("does not leak one team's transfers to another team", async () => {
    const other = await createTeam()
    const { body } = await asUser(other.owner, teamTransfers, { method: "GET" })
    expect(body.transfers).toEqual([])
    expect((await asUser(other.owner, teamDeleteTransfer, { params: { transferId: transfer.id } })).status).toBe(404)
    expect(await reload(transfer)).not.toBeNull()
  })

  it("reserves destructive and role-granting actions for the owner", async () => {
    const memberParams = { params: { userId: member._id.toString() } }
    expect((await asUser(admin, teamDeleteTransfer, { params: { transferId: transfer.id } })).status).toBe(403)
    expect((await asUser(admin, removeMember, { method: "DELETE", ...memberParams })).status).toBe(403)
    expect((await asUser(admin, changeRole, { method: "PUT", ...memberParams, body: { role: ROLES.ADMIN } })).status).toBe(403)
    expect((await asUser(member, changeRole, { method: "PUT", ...memberParams, body: { role: ROLES.ADMIN } })).status).toBe(403)
    expect((await User.findById(member._id)).role).toBe(ROLES.MEMBER)
    expect(await reload(transfer)).not.toBeNull()

    expect((await asUser(owner, changeRole, { method: "PUT", ...memberParams, body: { role: ROLES.ADMIN } })).status).toBe(200)
    expect((await User.findById(member._id)).role).toBe(ROLES.ADMIN)
    await vi.waitFor(() => expect(mailTo(member.email)).toHaveLength(1))
  })

  it("keeps a removed member's transfers with the team and signs them out", async () => {
    await signIn(member)
    const memberParams = { params: { userId: member._id.toString() } }
    expect((await asUser(owner, removeMember, { method: "DELETE", ...memberParams })).status).toBe(200)

    expect((await reload(transfer)).author.toString()).toBe(owner._id.toString())
    const removed = await User.findById(member._id)
    expect(removed.team).toBeUndefined()
    expect(removed.getPlan()).toBe("free")
    expect(await Session.countDocuments({ user: member._id })).toBe(0)

    await signIn(owner)
    expect((await call(getTransfer, { method: "GET", params: { transferId: transfer.id } })).status).toBe(200)
  })

  it("records the history in the team activity feed", async () => {
    const expected = [TEAM_EVENT.TRANSFER_CREATED, TEAM_EVENT.ROLE_CHANGED, TEAM_EVENT.MEMBER_REMOVED]
    await vi.waitFor(async () => expect(await TeamEvent.distinct("type", { team: team._id })).toEqual(expect.arrayContaining(expected)))
    const { body } = await asUser(owner, teamEvents, { method: "GET", path: "/api/team/events" })
    expect(body.events.map(event => event.type)).toEqual(expect.arrayContaining(expected))
  })
})
