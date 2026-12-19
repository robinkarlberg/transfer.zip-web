import { describe, expect, it } from "vitest"
import mongoose from "mongoose"
import { POST as createTransfer } from "@/app/api/transfer/new/route"
import { GET as getTransfer } from "@/app/api/transfer/[transferId]/route"
import { POST as remind } from "@/app/api/transfer/[transferId]/remind/route"
import { POST as completeUpload } from "@/app/api/upload/[secretCode]/complete/route"
import { POST as viewed } from "@/app/api/download/[secretCode]/viewed/route"
import { POST as downloaded } from "@/app/api/download/[secretCode]/downloaded/route"
import Transfer from "@/lib/server/mongoose/models/Transfer"
import EmailJob from "@/lib/server/mongoose/models/EmailJob"
import { workerUploadComplete } from "@/lib/server/workerApi"
import { AUTO_EXTENSION_MS } from "@/lib/transferNotifications"
import { deleteExpiredTransfers } from "../../../worker/lib/transferCleanup.js"
import { call, createUser, DAY, file, mailTo, outbox, processMail, reload, runAfter, setFields, signIn } from "./helpers"

// One transfer followed from upload to deletion. The steps share state and run in order.
describe("an emailed transfer, from upload to cleanup", () => {
  const ALEX = "alex@client.test"
  const EMMA = "emma@client.test"
  let owner, id, secretCode
  const token = async email => (await reload(id)).emailsSharedWith.find(entry => entry.email === email).token
  const visit = async (handler, activity, email) => {
    const res = await call(handler, {
      path: `/api/download/${secretCode}/${activity}?recipient=${await token(email)}`, params: { secretCode },
    })
    await runAfter()
    return res
  }

  it("creates the transfer on the storage node and holds emails until the upload completes", async () => {
    owner = await createUser()
    await signIn(owner)
    const res = await call(createTransfer, {
      body: { name: "Q4 deliverables", expiresInDays: 7, files: [file("film.mp4", 5000), file("notes.pdf", 100)], emails: [ALEX, EMMA] },
    })
    expect(res).toMatchObject({ status: 200, body: { success: true } })
    id = res.body.transfer.id
    secretCode = res.body.transfer.secretCode
    expect(res.body.idMap.map(entry => entry.tmpId)).toEqual(["film.mp4", "notes.pdf"])
    expect(res.body.transfer.nodeUrl).toBe("http://node.test")

    await processMail()
    expect(outbox).toHaveLength(0)
  })

  it("sends each recipient a personal link once the upload completes", async () => {
    const res = await call(completeUpload, { params: { secretCode } })
    expect(res.status).toBe(200)
    expect(workerUploadComplete).toHaveBeenCalledWith("http://node.test", id, expect.arrayContaining([expect.objectContaining({ name: "film.mp4" })]))

    await processMail()
    for (const email of [ALEX, EMMA]) {
      const [message] = mailTo(email)
      expect(message.subject).toContain("Files available")
      expect(message.html).toContain(`recipient=${await token(email)}`)
    }
    expect(outbox).toHaveLength(2)

    // A second completion call or mail pass must not send the emails again
    await call(completeUpload, { params: { secretCode } })
    await processMail()
    expect(outbox).toHaveLength(2)
  })

  it("schedules one automatic reminder two days after delivery", async () => {
    const transfer = await reload(id)
    for (const recipient of transfer.emailsSharedWith) {
      expect(recipient.reminderDueAt - recipient.emailSentAt).toBe(2 * DAY)
    }
  })

  it("tracks a recipient's view and download and tells the sender", async () => {
    expect((await visit(viewed, "viewed", ALEX)).status).toBe(200)
    expect((await visit(downloaded, "downloaded", ALEX)).status).toBe(200)
    await processMail()
    expect(mailTo(owner.email).map(message => message.subject)).toEqual([
      expect.stringContaining(`${ALEX} viewed Q4 deliverables`),
      expect.stringContaining(`${ALEX} downloaded Q4 deliverables`),
    ])

    await signIn(owner)
    const { body } = await call(getTransfer, { method: "GET", params: { transferId: id } })
    expect(body.transfer.statistics).toEqual({ downloads: { length: 1 }, views: { length: 1 } })
    const [alex, emma] = body.transfer.emailsSharedWith
    expect(alex).toMatchObject({ email: ALEX, viewedAt: expect.any(String), downloadedAt: expect.any(String) })
    expect(emma).toMatchObject({ email: EMMA, viewedAt: null, downloadedAt: null })
    expect(JSON.stringify(body)).not.toContain(await token(EMMA))
  })

  it("reminds only the recipient who has not downloaded, and only once", async () => {
    const past = new Date(Date.now() - 1000)
    await setFields(Transfer, id, { "emailsSharedWith.0.reminderDueAt": past, "emailsSharedWith.1.reminderDueAt": past })
    await processMail()
    expect(mailTo(EMMA).map(message => message.subject)).toEqual([expect.stringContaining("Reminder: Q4 deliverables")])
    expect(mailTo(ALEX)).toHaveLength(0)

    await processMail()
    expect(outbox).toHaveLength(1)
  })

  it("refuses a manual reminder inside the cooldown or for someone who already downloaded", async () => {
    await signIn(owner)
    const send = email => call(remind, { params: { transferId: id }, body: { email } })
    expect(await send(EMMA)).toMatchObject({ status: 409, body: { message: expect.stringContaining("last 24 hours") } })
    expect(await send(ALEX)).toMatchObject({ status: 409, body: { message: expect.stringContaining("already downloaded") } })
    expect(await send("stranger@client.test")).toMatchObject({ status: 404 })
  })

  it("extends by 30 days at expiry while someone has not downloaded, and stays out of cleanup", async () => {
    const expiry = new Date(Date.now() - 60_000)
    await setFields(Transfer, id, { expiresAt: expiry })
    await processMail()

    const transfer = await reload(id)
    expect(transfer.expiresAt).toEqual(new Date(expiry.getTime() + AUTO_EXTENSION_MS))
    expect(transfer.autoExtendedAt).toBeInstanceOf(Date)
    expect(await deleteExpiredTransfers(mongoose.connection.db, async () => {})).toBe(0)
    expect(outbox).toHaveLength(0)
  })

  it("expires for good the second time and is deleted from the node and the database", async () => {
    expect((await visit(downloaded, "downloaded", EMMA)).status).toBe(200)
    const expiry = new Date(Date.now() - 60_000)
    await setFields(Transfer, id, { expiresAt: expiry })

    // The worker may not delete before the expiry pass has looked at the transfer
    expect(await deleteExpiredTransfers(mongoose.connection.db, async () => {})).toBe(0)
    await processMail()
    expect((await reload(id)).expiryProcessedFor).toEqual(expiry)

    const deletedFromNode = []
    expect(await deleteExpiredTransfers(mongoose.connection.db, async (...args) => { deletedFromNode.push(args) })).toBe(1)
    expect(deletedFromNode).toEqual([["http://node.test", id]])
    expect(await reload(id)).toBeNull()
    expect(await EmailJob.countDocuments({ state: "pending" })).toBe(0)
  })
})
