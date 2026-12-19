const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"])
const MEDIA_TYPES = new Set(["audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4", "video/webm", "video/mp4"])
const TEXT_TYPES = new Set(["text/plain", "text/csv", "text/markdown", "application/json"])

/** @param {{ type: string, size: number }} file */
export function previewType(file) {
  if (!Number.isSafeInteger(file.size) || file.size < 0) return null
  if (TEXT_TYPES.has(file.type) && file.size <= 256 * 1024) return "text/plain"
  if (IMAGE_TYPES.has(file.type) && file.size <= 10 * 1024 ** 2) return file.type
  if (MEDIA_TYPES.has(file.type) && file.size <= 25 * 1024 ** 2) return file.type
  return null
}
