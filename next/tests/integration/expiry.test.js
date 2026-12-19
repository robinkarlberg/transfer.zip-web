import { beforeAll, describe, expect, it } from "vitest"
import crypto from "node:crypto"
import mongoose from "mongoose"
import Team from "@/lib/server/mongoose/models/Team"
import Transfer from "@/lib/server/mongoose/models/Transfer"
import User from "@/lib/server/mongoose/models/User"
import { AUTO_EXTENSION_MS } from "@/lib/transferNotifications"
import { deleteExpiredTransfers } from "../../../worker/lib/transferCleanup.js"
import { DAY, outbox, processMail, setFields } from "./helpers"

// Documents are inserted raw, in the shape older code left them in, so that the queries
// and schema defaults are tested against data that predates the current fields.
const ago = ms => new Date(Date.now() - ms)
const expired = ago(60_000)
const soon = new Date(Date.now() + DAY / 2)
const ids = {}
// The outbox is emptied between tests, so the expiry pass keeps what it delivered here
let delivered = []

const recipients = (...downloaded) => downloaded.map((done, i) => ({
  email: `r${i}@client.test`, token: crypto.randomUUID(), time: ago(7 * DAY), ...(done ? { downloadedAt: ago(DAY) } : {}),
}))

async function insertUser(fields) {
  const { insertedId } = await User.collection.insertOne({
    username: crypto.randomUUID(), role: "owner", plan: "free", planStatus: "inactive",
    notificationSettings: { transferDownloaded: true }, createdAt: ago(90 * DAY), ...fields,
  })
  return insertedId
}

async function insertTransfer(key, author, fields) {
  const { insertedId } = await Transfer.collection.insertOne({
    author, name: key, finishedUploading: true, secretCode: crypto.randomUUID(), nodeUrl: "http://node.test",
    files: [], views: [], downloads: [], emailsSharedWith: [],
    createdAt: ago(7 * DAY), uploadedAt: ago(7 * DAY), updatedAt: ago(7 * DAY), ...fields,
  })
  ids[key] = insertedId
}

const stored = key => Transfer.collection.findOne({ _id: ids[key] })
const cleanup = async () => {
  const deleted = []
  await deleteExpiredTransfers(mongoose.connection.db, async (nodeUrl, id) => { deleted.push(id) })
  return deleted.sort()
}

beforeAll(async () => {
  const solo = await insertUser({ email: "solo@example.test", plan: "starter", planStatus: "active" })
  const optedOut = await insertUser({ email: "optout@example.test", plan: "pro", planStatus: "active", notificationSettings: { autoExtend: false } })
  const lapsed = await insertUser({ email: "lapsed@example.test" })
  const team = (await Team.collection.insertOne({ name: "Studio", plan: "teams", planStatus: "active", users: [] })).insertedId
  const member = await insertUser({ email: "member@example.test", role: "member", team })
  const someoneDownloaded = { downloads: [{ time: ago(DAY) }] }

  await insertTransfer("waiting", solo, { expiresAt: expired, emailsSharedWith: recipients(true, false), ...someoneDownloaded })
  await insertTransfer("teamWaiting", member, { team, expiresAt: expired, emailsSharedWith: recipients(false) })
  await insertTransfer("everyoneDownloaded", solo, { expiresAt: expired, emailsSharedWith: recipients(true, true), ...someoneDownloaded })
  await insertTransfer("linkOnly", solo, { expiresAt: expired })
  await insertTransfer("legacyUntracked", solo, { expiresAt: expired, emailsSharedWith: [{ email: "old@client.test", time: ago(7 * DAY) }], ...someoneDownloaded })
  await insertTransfer("optedOut", optedOut, { expiresAt: expired, emailsSharedWith: recipients(false) })
  await insertTransfer("lapsed", lapsed, { expiresAt: expired, emailsSharedWith: recipients(false) })
  await insertTransfer("unfinishedUpload", solo, { expiresAt: expired, finishedUploading: false })
  await insertTransfer("noExpiry", solo, { emailsSharedWith: recipients(false) })
  await insertTransfer("expiringSoonEmailed", solo, { expiresAt: soon, emailsSharedWith: recipients(false) })
  await insertTransfer("expiringSoonLink", solo, { expiresAt: soon })
  await insertTransfer("expiringSoonDownloaded", solo, { expiresAt: soon, ...someoneDownloaded })
})

describe("what happens when transfers reach their expiry", () => {
  it("never deletes a finished transfer before the expiry pass has seen it", async () => {
    expect(await cleanup()).toEqual([String(ids.unfinishedUpload)])
    expect(await Transfer.countDocuments()).toBe(Object.keys(ids).length - 1)
  })

  it("extends emailed transfers with a waiting recipient and lets the rest expire", async () => {
    await processMail()
    delivered = [...outbox]

    for (const key of ["waiting", "teamWaiting"]) {
      const transfer = await stored(key)
      expect(transfer.expiresAt, key).toEqual(new Date(expired.getTime() + AUTO_EXTENSION_MS))
      expect(transfer.autoExtendedAt, key).toBeInstanceOf(Date)
      expect(transfer.expiryProcessedFor, key).toBeUndefined()
    }
    for (const key of ["everyoneDownloaded", "linkOnly", "legacyUntracked", "optedOut", "lapsed"]) {
      const transfer = await stored(key)
      expect(transfer.expiresAt, key).toEqual(expired)
      expect(transfer.autoExtendedAt, key).toBeUndefined()
      expect(transfer.expiryProcessedFor, key).toEqual(expired)
    }
    expect((await stored("noExpiry")).expiresAt).toBeUndefined()
  })

  it("tells creators about transfers nobody downloaded, and nothing else", async () => {
    const subjects = email => delivered.filter(message => message.to === email).map(message => message.subject.replace("[RKT-DEV] ", "")).sort()
    expect(subjects("solo@example.test")).toEqual(["Expired without downloads: linkOnly", "Expiring without downloads: expiringSoonLink"])
    expect(subjects("optout@example.test")).toEqual(["Expired without downloads: optedOut"])
    expect(subjects("lapsed@example.test")).toEqual(["Expired without downloads: lapsed"])
    expect(delivered).toHaveLength(4)

    // The emailed transfer expiring soon will be extended, so its creator is not warned yet
    expect((await stored("expiringSoonEmailed")).expiryWarningFor).toEqual(soon)
  })

  it("deletes exactly the transfers that expired, and nothing that was extended or is still live", async () => {
    const expectGone = ["everyoneDownloaded", "linkOnly", "legacyUntracked", "optedOut", "lapsed"]
    expect(await cleanup()).toEqual(expectGone.map(key => String(ids[key])).sort())
    const left = (await Transfer.collection.find({}).toArray()).map(transfer => transfer.name).sort()
    expect(left).toEqual(["expiringSoonDownloaded", "expiringSoonEmailed", "expiringSoonLink", "noExpiry", "teamWaiting", "waiting"])
  })

  it("extends only once: the second expiry is final", async () => {
    const secondExpiry = ago(30_000)
    await setFields(Transfer, ids.waiting, { expiresAt: secondExpiry })
    await processMail()
    const transfer = await stored("waiting")
    expect(transfer.expiresAt).toEqual(secondExpiry)
    expect(transfer.expiryProcessedFor).toEqual(secondExpiry)
    expect(await cleanup()).toEqual([String(ids.waiting)])
  })
})
