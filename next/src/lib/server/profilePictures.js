import "server-only"
import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { deleteObjectFromS3, getPublicAssetUrl, uploadBufferToS3 } from "./publicAssets"

export function getProfilePicturePath(userId) {
  return `assets/profile-pictures/${userId}/picture.webp`
}

/** @param {Buffer} buffer */
export async function prepareProfilePicture(buffer) {
  const image = sharp(buffer, { limitInputPixels: 40_000_000 })
  const metadata = await image.metadata()
  if (!["jpeg", "png", "webp", "gif"].includes(metadata.format)) {
    throw new Error("Choose a JPG, PNG, WebP or GIF image")
  }
  return image
    .rotate()
    .resize(256, 256, { fit: "cover", position: "centre" })
    .webp({ quality: 85 })
    .toBuffer()
}

/** @param {Buffer} buffer */
export async function uploadProfilePicture(userId, buffer) {
  const key = getProfilePicturePath(userId)
  await uploadBufferToS3({ buffer, key, contentType: "image/webp", cacheControl: "no-cache" })
  return `${getPublicAssetUrl(key)}?v=${randomUUID()}`
}

export async function deleteProfilePicture(userId) {
  await deleteObjectFromS3({ key: getProfilePicturePath(userId) })
}
