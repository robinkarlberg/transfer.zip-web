import { expect, it, vi } from "vitest"
import { POST as sign } from "@/app/api/sign/route"
import { previewType } from "@/lib/filePreview"
import { workerSign } from "@/lib/server/workerApi"
import Transfer from "@/lib/server/mongoose/models/Transfer"
import { call, createUser, file, sendTransfer, setFields, signOut } from "./helpers"

it("signs a short-lived preview only for a supported file on the completed transfer", async () => {
  const author = await createUser()
  const transfer = await sendTransfer(author, { files: [
    file(), { ...file("markup.svg"), type: "image/svg+xml" }, file("oversize.jpg", 11 * 1024 ** 2),
  ] })
  const other = await sendTransfer(author)
  signOut()
  vi.mocked(workerSign).mockClear()
  const request = fileId => call(sign, { body: { secretCode: transfer.secretCode, scope: "preview", fileId } })
  expect((await request(other.files[0].id)).status).toBe(404)
  expect((await request(transfer.files[1].id)).status).toBe(404)
  expect((await request(transfer.files[2].id)).status).toBe(404)
  expect((await request(undefined)).status).toBe(404)
  expect(workerSign).not.toHaveBeenCalled()

  const fileId = transfer.files[0].id
  expect((await request(fileId)).status).toBe(200)
  expect(workerSign).toHaveBeenCalledWith({ tid: transfer.id, scope: "preview", fileId, filesCount: 3, size: 1000 }, "1m")
  await setFields(Transfer, transfer.id, { finishedUploading: false })
  expect((await request(fileId)).status).toBe(409)
  expect(workerSign).toHaveBeenCalledTimes(1)
})

it("renders text as plain text and bounds previews by format", () => {
  expect(previewType({ type: "text/html", size: 100 })).toBeNull()
  expect(previewType({ type: "application/json", size: 100 })).toBe("text/plain")
  expect(previewType({ type: "text/plain", size: 256 * 1024 + 1 })).toBeNull()
  expect(previewType({ type: "video/mp4", size: 25 * 1024 ** 2 })).toBe("video/mp4")
  expect(previewType({ type: "audio/mpeg", size: 25 * 1024 ** 2 + 1 })).toBeNull()
})
