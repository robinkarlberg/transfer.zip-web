import { EMAILS_PER_DAY_LIMIT } from "@/lib/getMaxRecipientsForPlan"
import SentEmail from "@/lib/server/mongoose/models/SentEmail"
import TransferRequest from "@/lib/server/mongoose/models/TransferRequest"
import Team from "@/lib/server/mongoose/models/Team"
import { GET as getEvents } from "@/app/api/team/events/route"
import { POST as activateRequest } from "@/app/api/transferrequest/[transferRequestId]/activate/route"
import { ROLES } from "@/lib/roles"
import { describe, expect, it, vi } from "vitest"
import { POST as createRequest } from "@/app/api/transferrequest/new/route"
import { POST as deactivateRequest } from "@/app/api/transferrequest/[transferRequestId]/deactivate/route"
import { POST as deleteRequest } from "@/app/api/transferrequest/[transferRequestId]/delete/route"
import { GET as listSubmissions } from "@/app/api/transferrequest/[transferRequestId]/submissions/route"
import { POST as createTransfer } from "@/app/api/transfer/new/route"
import { POST as completeUpload } from "@/app/api/upload/[secretCode]/complete/route"
import Transfer from "@/lib/server/mongoose/models/Transfer"
import { workerTransferDelete } from "@/lib/server/workerApi"
import { call, createTeam, createUser, DAY, file, mailTo, outbox, processMail, reload, signIn, signOut } from "./helpers"

// A client uploading to a request link has no account, so every upload here is made signed out.
describe("a file request, from link to received files", () => {
  let owner, request
  const upload = async fields => {
    signOut()
    return call(createTransfer, { body: { transferRequestSecretCode: request.secretCode, files: [file("brief.pdf", 2000)], ...fields } })
  }
  const submissions = async () => {
    await signIn(owner)
    return call(listSubmissions, {
      method: "GET", path: `/api/transferrequest/${request.id}/submissions`, params: { transferRequestId: request.id },
    })
  }

  it("gives a subscriber an upload link", async () => {
    signOut()
    expect((await call(createRequest, { body: { name: "Brand assets" } })).status).toBe(401)

    owner = await createUser()
    await signIn(owner)
    const res = await call(createRequest, { body: { name: "Brand assets" } })
    expect(res.status).toBe(200)
    request = res.body.transferRequest
    expect(request.uploadUrl).toContain(request.secretCode)
  })

  it("accepts an upload from a client without an account and emails the owner", async () => {
    const res = await upload({ submission: { name: "Alex Berg", email: "alex@client.test", message: "Logos attached" } })
    expect(res.status).toBe(200)
    const transfer = await reload(res.body.transfer)
    expect(transfer.author).toBeUndefined()
    expect(transfer.name).toBe("Brand assets")
    expect(Math.round((transfer.expiresAt - Date.now()) / DAY)).toBe(14)

    // Nothing reaches the owner until the client's upload has finished
    await processMail()
    expect((await submissions()).body.submissions).toEqual([])
    expect(outbox).toHaveLength(0)

    signOut()
    await call(completeUpload, { params: { secretCode: transfer.secretCode } })
    await processMail()
    const [message] = mailTo(owner.email)
    expect(message.subject).toContain("Files received")
    expect(message.html).toContain(`/app/requests/${request.id}/${transfer._id}`)

    const { body } = await submissions()
    expect(body.submissions).toHaveLength(1)
    expect(body.submissions[0]).toMatchObject({
      submission: { name: "Alex Berg", email: "alex@client.test", message: "Logos attached" },
      files: [expect.objectContaining({ name: "brief.pdf", size: 2000 })],
    })
  })

  it("does not let the client turn a request upload into outgoing email", async () => {
    const res = await upload({ emails: ["victim@example.test"] })
    expect(res).toMatchObject({ status: 400, body: { message: expect.stringContaining("Cannot send emails") } })
  })

  it("keeps submissions private to the request owner", async () => {
    await signIn(await createUser())
    const res = await call(listSubmissions, {
      method: "GET", path: `/api/transferrequest/${request.id}/submissions`, params: { transferRequestId: request.id },
    })
    expect(res.status).toBe(404)
    expect((await call(deactivateRequest, { params: { transferRequestId: request.id } })).status).toBe(404)
    expect((await call(deleteRequest, { params: { transferRequestId: request.id } })).status).toBe(404)
    expect(await Transfer.countDocuments({ transferRequest: request.id })).toBe(1)
  })

  it("turns uploads away once the owner closes the request", async () => {
    await signIn(owner)
    expect((await call(deactivateRequest, { params: { transferRequestId: request.id } })).status).toBe(200)
    expect(await upload()).toMatchObject({ status: 409, body: { message: "This file request is closed" } })
    expect(await upload({ transferRequestSecretCode: "does-not-exist" })).toMatchObject({ status: 404 })
  })

  it("deletes the received files together with the request", async () => {
    const [received] = await Transfer.find({ transferRequest: request.id })
    await signIn(owner)
    const res = await call(deleteRequest, { params: { transferRequestId: request.id } })
    expect(res).toMatchObject({ status: 200, body: { deletedTransfersCount: 1 } })
    expect(await Transfer.countDocuments({ transferRequest: request.id })).toBe(0)
    expect(workerTransferDelete).toHaveBeenCalledWith("http://node.test", received._id.toString())
  })
})

describe("a request that asks who is uploading", () => {
  it("requires a name and an email address", async () => {
    await signIn(await createUser())
    const { body: { transferRequest } } = await call(createRequest, { body: { name: "Signed forms", requireIdentification: true } })
    signOut()
    const upload = submission => call(createTransfer, {
      body: { transferRequestSecretCode: transferRequest.secretCode, files: [file()], submission },
    })
    expect((await upload(undefined)).status).toBe(400)
    expect((await upload({ name: "Alex" })).status).toBe(400)
    expect((await upload({ name: "Alex", email: "not-an-email" })).status).toBe(400)
    expect((await upload({ name: "Alex", email: "alex@client.test" })).status).toBe(200)
  })
})

it("shows member request changes in the right team's activity feed once per action", async () => {
  const { owner, members: [member] } = await createTeam(ROLES.MEMBER)
  await signIn(member)
  const { body: { transferRequest } } = await call(createRequest, { body: { name: "Team proofs" } })
  const params = { transferRequestId: transferRequest.id }
  for (const action of [deactivateRequest, deactivateRequest, activateRequest, deleteRequest]) {
    expect((await call(action, { params })).status).toBe(200)
  }
  const events = async () => (await call(getEvents, { method: "GET", path: "/api/team/events?filter=requests" })).body.events
  await signIn(owner)
  await vi.waitFor(async () => expect(await events()).toHaveLength(3))
  const rows = await events()
  expect(rows.map(event => event.type).sort()).toEqual(["transfer_request_activated", "transfer_request_deactivated", "transfer_request_deleted"])
  for (const row of rows) {
    expect(row.actor.id).toBe(member.id)
    expect(row.data).toMatchObject({ transferRequestId: transferRequest.id, transferRequestName: "Team proofs", byAdmin: false })
  }
  await signIn((await createTeam()).owner)
  expect(await events()).toEqual([])
})

it("uses the requesting member's own storage and stops accepting uploads after cancellation", async () => {
  const { owner, team, members: [member] } = await createTeam(ROLES.MEMBER)
  await signIn(member)
  const { body: { transferRequest } } = await call(createRequest, { body: { name: "Footage" } })
  const upload = size => call(createTransfer, { body: { transferRequestSecretCode: transferRequest.secretCode, files: [file("film", size)] } })
  await signIn(owner)
  expect((await upload(1e12)).status).toBe(200)
  await owner.populate("team")
  await member.populate("team")
  expect((await owner.getStorage()).usedStorageBytes).toBe(0)
  expect((await member.getStorage()).usedStorageBytes).toBe(1e12)
  signOut()
  expect((await upload(1)).status).toBe(409)
  await Team.updateOne({ _id: team.id }, { $set: { planStatus: "inactive" } })
  expect((await upload(1)).body.message).toBe("This file request is closed")
  await signIn(member)
  expect((await call(createRequest, { body: {} })).status).toBe(401)
})

it("checks the entire request email batch before sending anyone an upload link", async () => {
  const author = await createUser()
  await signIn(author)
  const emails = ["first@example.test", "last@example.test"]
  await SentEmail.insertMany(Array.from({ length: EMAILS_PER_DAY_LIMIT - 1 }, () => ({ userEmail: author.email, to: [emails[0]] })))
  expect((await call(createRequest, { body: { emails } })).status).toBe(429)
  expect(outbox).toHaveLength(0)
  expect(await TransferRequest.countDocuments({ author: author.id })).toBe(0)
  const result = await call(createRequest, { body: { emails: [emails[0]] } })
  expect(result.status).toBe(200)
  expect(mailTo(emails[0])).toHaveLength(1)
  const request = await TransferRequest.findById(result.body.transferRequest.id)
  expect(request.emailsSharedWith.map(entry => entry.email)).toEqual([emails[0]])
})
