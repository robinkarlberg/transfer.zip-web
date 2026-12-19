import { afterAll, beforeAll, beforeEach, vi } from "vitest"
import crypto from "node:crypto"
import mongoose from "mongoose"
import { context } from "./context"

// Hosted mode, so plan and permission gates behave as they do in production.
process.env.NEXT_PUBLIC_SELFHOST = "false"
process.env.SITE_URL = "https://transfer.test"
process.env.NEXT_PUBLIC_SITE_NAME = "Transfer.zip"
process.env.RESEND_API_KEY = "test"
delete process.env.NEXT_PUBLIC_DL_DOMAIN

// Everything outside this process is replaced: the email provider, the worker and the request scope.
vi.mock("resend", async () => {
  const { context } = await import("./context")
  class Resend {
    emails = {
      send: async (message, options) => {
        context.outbox.push({ ...message, options })
        return { data: { id: crypto.randomUUID() }, error: null }
      },
    }
  }
  return { Resend }
})
vi.mock("@/lib/server/workerApi", () => ({
  workerSign: vi.fn(async () => ({ success: true, token: "test-token" })),
  workerGeoSlow: vi.fn(async () => ({ success: true, geo: null })),
  workerTransferDelete: vi.fn(async () => ({ success: true })),
  workerUploadComplete: vi.fn(async () => ({ success: true })),
}))
vi.mock("@/lib/server/config", () => ({
  getConf: () => ({ nodes: [{ url: "http://node.test", region: "EU" }] }),
}))
vi.mock("@/lib/server/mongoose/db", async () => {
  const { default: mongoose } = await import("mongoose")
  return { default: async () => mongoose }
})
vi.mock("next/headers", async () => {
  const { context } = await import("./context")
  return { cookies: async () => context.cookies, headers: async () => context.headers }
})
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock("next/server", async importOriginal => {
  const { context } = await import("./context")
  return { ...await importOriginal(), after: task => { context.afterTasks.push(task) } }
})

function mongoUrl() {
  if (process.env.MONGODB_TEST_URL) return process.env.MONGODB_TEST_URL
  const { MONGO_INITDB_ROOT_USERNAME: user, MONGO_INITDB_ROOT_PASSWORD: pass, MONGODB_HOST_PORT: port } = process.env
  if (!user || !pass) {
    throw new Error("Integration tests need MongoDB. Run `npm run test:integration` (reads ../.env) or set MONGODB_TEST_URL.")
  }
  return `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@localhost:${port || 27017}`
}

beforeAll(async () => {
  // A fresh database per test file. The prefix is what afterAll is allowed to drop.
  const dbName = `tz_itest_${crypto.randomBytes(6).toString("hex")}`
  process.env.MONGODB_DB_NAME = dbName
  await mongoose.connect(mongoUrl(), { dbName, serverSelectionTimeoutMS: 5000 })
})

beforeEach(() => {
  context.cookies.clear()
  context.afterTasks.length = 0
  context.outbox.length = 0
})

afterAll(async () => {
  const db = mongoose.connection.db
  if (db && db.databaseName.startsWith("tz_itest_")) {
    // Index builds still in flight would recreate collections after the drop.
    await Promise.all(Object.values(mongoose.models).map(model => model.init().catch(() => {})))
    await db.dropDatabase()
  }
  await mongoose.disconnect()
})
