import { NextRequest } from "next/server"
import mongoose from "mongoose"
import Session from "@/lib/server/mongoose/models/Session"
import Team from "@/lib/server/mongoose/models/Team"
import Transfer from "@/lib/server/mongoose/models/Transfer"
import User from "@/lib/server/mongoose/models/User"
import { PLANS } from "@/lib/pricing"
import { ROLES } from "@/lib/roles"
import { context } from "./context"

export const DAY = 24 * 60 * 60 * 1000
export const outbox = context.outbox

let counter = 0

/** A subscriber on an active plan, unless overridden. */
export async function createUser(fields = {}) {
  counter++
  return User.create({
    email: `user${counter}@example.test`, fullName: `User ${counter}`, onboarded: true,
    plan: PLANS.pro.id, planStatus: "active", ...fields,
  })
}

/** A team on an active plan with an owner and the given extra roles, in order. */
export async function createTeam(...roles) {
  const team = await Team.create({ name: "Studio", plan: PLANS.teams.id, planStatus: "active", seats: 5, onboarded: true })
  const members = []
  for (const role of [ROLES.OWNER, ...roles]) {
    members.push(await createUser({ plan: "free", planStatus: "inactive", team: team._id, role }))
  }
  await Team.updateOne({ _id: team._id }, { $set: { users: members.map(member => member._id) } })
  return { team, owner: members[0], members: members.slice(1) }
}

/** Requests after this are made with this user's session cookie. */
export async function signIn(user) {
  const session = await Session.create({ user: user._id })
  context.cookies.set("token", session.token)
}

export function signOut() {
  context.cookies.delete("token")
}

/**
 * Calls a route handler the way Next does and returns its status and parsed body.
 * @param {(req: NextRequest, ctx: object) => Promise<Response>} handler
 * @param {{ method?: string, path?: string, body?: object, params?: object }} [options]
 */
export async function call(handler, { method = "POST", path = "/", body, params = {} } = {}) {
  const req = new NextRequest(`https://transfer.test${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "user-agent": "Mozilla/5.0 (Macintosh) Safari/605.1.15", ...(body === undefined ? {} : { "content-type": "application/json" }) },
  })
  const res = await handler(req, { params: Promise.resolve(params) })
  return { status: res.status, body: await res.json() }
}

/** Runs the work a handler deferred with `after()`, such as activity notifications. */
export async function runAfter() {
  for (const task of context.afterTasks.splice(0)) await task()
}

/** One tick of the worker's 15 second mail loop: queue what is due, then deliver. */
export async function processMail() {
  const { POST } = await import("@/app/api/internal/mail/process/route")
  return (await POST()).json()
}

/** Messages delivered to one address, oldest first. */
export const mailTo = email => context.outbox.filter(message => [message.to].flat().includes(email))

/** Reads a transfer straight from the database, bypassing any cached document. */
export const reload = transfer => Transfer.findById(transfer._id || transfer.id || transfer)

/** Moves a stored date into the past, standing in for time passing. */
export async function setFields(model, id, fields) {
  await model.collection.updateOne({ _id: new mongoose.Types.ObjectId(String(id)) }, { $set: fields })
}

export const file = (name = "photo.jpg", size = 1000) => ({ tmpId: name, name, size, type: "image/jpeg" })

/** Creates and finishes a transfer through the real routes, signed in as `user`. */
export async function sendTransfer(user, fields = {}) {
  const { POST: createTransfer } = await import("@/app/api/transfer/new/route")
  const { POST: completeUpload } = await import("@/app/api/upload/[secretCode]/complete/route")
  await signIn(user)
  const created = await call(createTransfer, { body: { name: "Files", expiresInDays: 7, files: [file()], ...fields } })
  if (created.status !== 200) throw new Error(`Could not create transfer: ${created.body.message}`)
  const { transfer } = created.body
  await call(completeUpload, { params: { secretCode: transfer.secretCode } })
  return transfer
}
