import { afterEach, describe, expect, it, vi } from "vitest"
import sharp from "sharp"
import { prepareProfilePicture, uploadProfilePicture, deleteProfilePicture } from "@/lib/server/profilePictures"
import { deleteObjectFromS3, uploadBufferToS3 } from "@/lib/server/publicAssets"

vi.mock("@/lib/server/publicAssets", async importOriginal => ({
  ...await importOriginal(),
  uploadBufferToS3: vi.fn(),
  deleteObjectFromS3: vi.fn(),
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe("profile picture processing", () => {
  it.each(["jpeg", "png", "webp", "gif"])("normalizes a %s upload and strips metadata", async format => {
    const input = await sharp({ create: { width: 480, height: 320, channels: 3, background: "#2563eb" } })
      .withMetadata({ orientation: 6 })
      .toFormat(format)
      .toBuffer()
    const result = await prepareProfilePicture(input)
    const metadata = await sharp(result).metadata()
    expect(metadata).toMatchObject({ width: 256, height: 256, format: "webp" })
    expect(metadata.exif).toBeUndefined()
    expect(metadata.orientation).toBeUndefined()
  })

  it("rejects corrupt files instead of storing them as pictures", async () => {
    await expect(prepareProfilePicture(Buffer.from("not an image"))).rejects.toThrow()
  })

  it("rejects SVG even if it is submitted with a raster MIME type", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>')
    await expect(prepareProfilePicture(svg)).rejects.toThrow("Choose a JPG, PNG, WebP or GIF image")
  })

  it("rejects excessive decoded dimensions before resizing", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10000" height="10000"/>')
    await expect(prepareProfilePicture(svg)).rejects.toThrow(/pixel limit/i)
  })
})

describe("profile picture storage", () => {
  it("replaces the same object with a fresh URL and revalidates cached pictures", async () => {
    vi.stubEnv("S3_PUBLIC_URL", "https://assets.example.test/")
    const buffer = Buffer.from("processed image")
    const first = await uploadProfilePicture("user1", buffer)
    const second = await uploadProfilePicture("user1", buffer)
    expect(first).toMatch(/^https:\/\/assets\.example\.test\/assets\/profile-pictures\/user1\/picture\.webp\?v=/)
    expect(first).not.toBe(second)
    expect(uploadBufferToS3).toHaveBeenLastCalledWith({
      buffer,
      key: "assets/profile-pictures/user1/picture.webp",
      contentType: "image/webp",
      cacheControl: "no-cache",
    })
  })

  it("removes the stored picture", async () => {
    await deleteProfilePicture("user1")
    expect(deleteObjectFromS3).toHaveBeenCalledWith({ key: "assets/profile-pictures/user1/picture.webp" })
  })
})
