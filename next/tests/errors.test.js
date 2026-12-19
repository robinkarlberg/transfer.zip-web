import { afterEach, describe, expect, it, vi } from "vitest"
import { logError, logWarn } from "@/lib/server/errors"

afterEach(() => vi.restoreAllMocks())

// Logging is deferred to a microtask so the chained context is included
const flush = () => new Promise(resolve => queueMicrotask(resolve))

describe("error logging", () => {
  it("keeps the message and stack of a thrown Error, with its context", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    logError(new Error("Upload failed")).forRoute("/api/transfer/new").forUserId("user-1").forTransferId("transfer-1")
    await flush()
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      message: "Upload failed", stack: expect.stringContaining("Upload failed"),
      route: "/api/transfer/new", userId: "user-1", transferId: "transfer-1",
    }))
  })

  it("logs a plain message as a message", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    logWarn("Subscription required").forRoute("/api/transfer/new")
    await flush()
    expect(warn).toHaveBeenCalledExactlyOnceWith({ message: "Subscription required", route: "/api/transfer/new" })
  })

  it("passes structured details through unchanged", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    logError({ message: "Email delivery exhausted retries", emailJob: "job-1" })
    await flush()
    expect(error).toHaveBeenCalledExactlyOnceWith({ message: "Email delivery exhausted retries", emailJob: "job-1" })
  })
})
