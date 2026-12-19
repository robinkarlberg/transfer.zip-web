import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import mongoose from "mongoose"

export const ARTIFACTS = path.join(__dirname, "..", ".artifacts")
export const SEED_FILE = path.join(ARTIFACTS, "seed.json")
export const authFile = name => path.join(ARTIFACTS, "auth", `${name}.json`)

// Every account the browser tests own. Anything these accounts created is removed after a run.
export const E2E_EMAIL = /@e2e\.transfer\.test$/
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const ago = ms => new Date(Date.now() - ms)

export function baseURL() {
  return process.env.E2E_BASE_URL || "http://localhost:3000"
}

/** The tests write to the database behind the app, so they only ever run against a local stack. */
export function assertLocal() {
  const { hostname } = new URL(baseURL())
  if (hostname !== "localhost" && hostname !== "127.0.0.1") {
    throw new Error(`Browser tests seed and delete data. Refusing to run against ${hostname}.`)
  }
}

export async function connect() {
  const { MONGO_INITDB_ROOT_USERNAME: user, MONGO_INITDB_ROOT_PASSWORD: pass, MONGODB_HOST_PORT: port, MONGODB_DB_NAME: dbName } = process.env
  if (!user || !pass || !dbName) {
    throw new Error("Browser tests need the MongoDB settings from ../.env. Run them with `npm run test:browser`.")
  }
  await mongoose.connect(`mongodb://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@localhost:${port || 27017}`, {
    dbName, serverSelectionTimeoutMS: 5000,
  })
  return mongoose.connection.db
}

export const disconnect = () => mongoose.disconnect()
export const objectId = id => new mongoose.Types.ObjectId(String(id))

/** Removes every document owned by the test accounts. Returns the transfers so their files can be deleted too. */
export async function removeTestData(db) {
  const users = await db.collection("users").find({ email: E2E_EMAIL }).toArray()
  const userIds = users.map(user => user._id)
  const teamIds = users.map(user => user.team).filter(Boolean)
  const requests = await db.collection("transferrequests").find({ author: { $in: userIds } }).toArray()
  const requestIds = requests.map(request => request._id)
  const transfers = await db.collection("transfers").find({
    $or: [{ author: { $in: userIds } }, { transferRequest: { $in: requestIds } }, { team: { $in: teamIds } }],
  }).project({ nodeUrl: 1 }).toArray()
  const transferIds = transfers.map(transfer => transfer._id)

  await db.collection("emailjobs").deleteMany({ transfer: { $in: transferIds } })
  await db.collection("transfers").deleteMany({ _id: { $in: transferIds } })
  await db.collection("transferrequests").deleteMany({ _id: { $in: requestIds } })
  await db.collection("teamevents").deleteMany({ team: { $in: teamIds } })
  await db.collection("teaminvites").deleteMany({ team: { $in: teamIds } })
  await db.collection("teams").deleteMany({ _id: { $in: teamIds } })
  await db.collection("brandprofiles").deleteMany({ author: { $in: userIds } })
  await db.collection("sentemails").deleteMany({ userEmail: E2E_EMAIL })
  await db.collection("sessions").deleteMany({ user: { $in: userIds } })
  await db.collection("users").deleteMany({ _id: { $in: userIds } })
  return transfers
}

// No notification emails: local dev can hold a real email API key.
const QUIET = {
  transferViewed: false, transferDownloaded: false, transferReceived: false,
  expiryWarnings: false, expiredWithoutDownloads: false, recipientReminders: false,
}

async function insertUser(db, name, fields) {
  const user = {
    email: `${name}@e2e.transfer.test`, username: crypto.randomUUID(), language: "en",
    plan: "free", planStatus: "inactive", planInterval: "month", planCurrency: "usd", planCancelling: false,
    usedFreeTrial: true, onboarded: true, role: "owner", notificationSettings: QUIET,
    createdAt: ago(30 * DAY), updatedAt: ago(30 * DAY), ...fields,
  }
  const { insertedId } = await db.collection("users").insertOne(user)
  const token = crypto.randomUUID()
  await db.collection("sessions").insertOne({ token, user: insertedId, createdAt: new Date(), updatedAt: new Date() })

  // A signed-in browser state for this account, loaded by tests with test.use({ storageState })
  const { hostname } = new URL(baseURL())
  fs.mkdirSync(path.dirname(authFile(name)), { recursive: true })
  fs.writeFileSync(authFile(name), JSON.stringify({
    cookies: [{ name: "token", value: token, domain: hostname, path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }],
    origins: [],
  }))
  return { id: insertedId.toString(), email: user.email, fullName: user.fullName }
}

async function insertTransfer(db, fields) {
  const transfer = {
    finishedUploading: true, secretCode: crypto.randomUUID(), language: "en", nodeUrl: "http://localhost:3050",
    files: [], views: [], downloads: [], emailsSharedWith: [],
    createdAt: ago(3 * DAY), uploadedAt: ago(3 * DAY), updatedAt: ago(3 * DAY), expiresAt: new Date(Date.now() + 4 * DAY),
    ...fields,
  }
  const { insertedId } = await db.collection("transfers").insertOne(transfer)
  return { id: insertedId.toString(), secretCode: transfer.secretCode, name: transfer.name }
}

const files = (...entries) => entries.map(([name, size, type]) => ({ _id: new mongoose.Types.ObjectId(), name, size, type }))
const recipient = (email, fields = {}) => ({ email, token: crypto.randomUUID(), time: ago(3 * DAY), emailSentAt: ago(3 * DAY), ...fields })

/** Accounts and transfers in known states, so pages have something realistic to show. */
export async function seed(db) {
  const owner = await insertUser(db, "owner", { fullName: "Olivia Owner", plan: "pro", planStatus: "active" })
  // Signing out ends the session for real, so that test gets an account nothing else uses
  const leaver = await insertUser(db, "leaver", { fullName: "Lena Leaver", plan: "starter", planStatus: "active" })

  const { insertedId: team } = await db.collection("teams").insertOne({
    name: "E2E Studio", plan: "teams", planStatus: "active", planInterval: "month", planCurrency: "usd",
    planValidUntil: new Date(Date.now() + 14 * DAY), seats: 5, onboarded: true, users: [], createdAt: ago(30 * DAY), updatedAt: ago(30 * DAY),
  })
  const teamOwner = await insertUser(db, "team-owner", { fullName: "Tara Teamlead", team })
  const teamMember = await insertUser(db, "team-member", { fullName: "Marcus Member", team, role: "member" })
  await db.collection("teams").updateOne({ _id: team }, { $set: { users: [objectId(teamOwner.id), objectId(teamMember.id)] } })

  for (const name of ["new-team", "pending-team"]) {
    const { insertedId } = await db.collection("teams").insertOne({
      name: "North Studio", plan: "teams", planStatus: "active", seats: 3, onboarded: false,
    })
    const owner = await insertUser(db, name, { team: insertedId })
    await db.collection("teams").updateOne({ _id: insertedId }, { $set: { users: [objectId(owner.id)] } })
    if (name === "pending-team") {
      await db.collection("teaminvites").insertOne({
        team: insertedId, invitedBy: objectId(owner.id), email: "pending@e2e.transfer.test",
        role: "admin", token: crypto.randomUUID(), createdAt: new Date(),
      })
    }
  }

  // Recipients in each state the tracking UI can show. No real files behind it.
  const emailed = await insertTransfer(db, {
    author: objectId(owner.id), name: "Seeded campaign files", description: "Final exports for review.",
    files: files(["Campaign film.mp4", 1_800_000_000, "video/mp4"], ["Key visual.tif", 24_000_000, "image/tiff"], ["Brand guidelines.pdf", 4_200_000, "application/pdf"]),
    views: [{ time: ago(2 * DAY) }, { time: ago(DAY) }], downloads: [{ time: ago(2 * DAY) }],
    emailsSharedWith: [
      recipient("alex@studio.test", { viewedAt: ago(2 * DAY), downloadedAt: ago(2 * DAY) }),
      recipient("emma@agency.test", { viewedAt: ago(DAY), lastReminderAt: ago(2 * HOUR), lastReminderSentAt: ago(2 * HOUR), reminderAutomatic: true }),
      recipient("john@brand.test"),
    ],
  })
  // Tests that rename or reschedule a transfer use this one, so the others keep a known state
  const editable = await insertTransfer(db, {
    author: objectId(owner.id), name: "Seeded draft", description: "Original message.",
    files: files(["Draft.pdf", 900_000, "application/pdf"]),
  })
  const teamTransfer = await insertTransfer(db, {
    author: objectId(teamMember.id), team, name: "Seeded team delivery",
    files: files(["Storyboard.pdf", 12_000_000, "application/pdf"]),
  })
  const { insertedId: secondTeam } = await db.collection("teams").insertOne({
    name: "E2E Admin Studio", plan: "teams", planStatus: "active", seats: 4, onboarded: true,
  })
  const admin = await insertUser(db, "team-admin", { fullName: "Ada Admin", team: secondTeam, role: "admin" })
  const colleague = await insertUser(db, "colleague", { fullName: "Chris Colleague", team: secondTeam, role: "member" })
  const secondOwner = await insertUser(db, "second-owner", { fullName: "Alex Owner", team: secondTeam })
  await db.collection("teams").updateOne({ _id: secondTeam }, {
    $set: { users: [admin, colleague, secondOwner].map(user => objectId(user.id)) },
  })
  const { insertedId: brandProfile } = await db.collection("brandprofiles").insertOne({
    author: objectId(secondOwner.id), team: secondTeam, name: "E2E Design", backgroundUrl: "/img/og/home.jpg",
  })
  const branded = await insertTransfer(db, {
    author: objectId(colleague.id), team: secondTeam, name: "Extended storyboard", brandProfile,
    files: files(["Storyboard.pdf", 12000, "application/pdf"]),
    createdAt: ago(350 * DAY), expiresAt: new Date(Date.now() + 28 * DAY), autoExtendedAt: ago(2 * DAY),
  })
  const events = [
    ["invite_accepted", teamMember.id, { email: teamMember.email }, 6 * DAY],
    ["transfer_created", teamMember.id, { transferId: teamTransfer.id, transferName: teamTransfer.name, fileCount: 1 }, 3 * DAY],
    ["role_changed", teamOwner.id, { email: teamMember.email, from: "admin", to: "member" }, DAY],
  ]
  await db.collection("teamevents").insertMany(events.map(([type, actor, data, age]) => ({
    team, type, actor: objectId(actor), data, createdAt: ago(age), updatedAt: ago(age),
  })))

  const seeded = { owner, leaver, teamOwner, teamMember, transfers: { emailed, editable, branded, team: teamTransfer } }
  fs.writeFileSync(SEED_FILE, JSON.stringify(seeded, null, 2))
  return seeded
}

/** What globalSetup seeded: account details and transfer ids. */
export const seeded = () => JSON.parse(fs.readFileSync(SEED_FILE, "utf8"))
