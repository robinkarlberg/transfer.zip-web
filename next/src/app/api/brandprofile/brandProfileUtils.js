import { deleteObjectFromS3, getPublicAssetUrl, uploadBufferToS3 } from "@/lib/server/publicAssets";
import sharp from "sharp";

export async function cropIconTo64Png(buffer) {
  return await sharp(buffer)
    .resize(64, 64, {
      fit: 'contain',
      position: 'center',
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .png()
    .toBuffer()
}

export async function cropBackgroundTo1920x1080(buffer) {
  return await sharp(buffer)
    .resize(1920, 1080, {
      fit: 'cover',
      position: 'center'
    })
    .jpeg()
    .toBuffer()
}

export async function dataUrlToBuffer(url) {
  if (typeof url !== 'string') {
    throw new Error('Invalid URL')
  }
  try {
    const parsed = new URL(url)
    if (!['data:'].includes(parsed.protocol)) {
      throw new Error('Unsupported protocol')
    }
  } catch {
    throw new Error('Malformed URL')
  }

  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to fetch image: ${res.status}`)
  const buffer = await res.arrayBuffer()
  return Buffer.from(buffer)
}

export function getBrandIconUrl(brandProfileId) {
  return getPublicAssetUrl(getBrandIconPath(brandProfileId))
}

export function getBrandBackgroundUrl(brandProfileId) {
  return getPublicAssetUrl(getBrandBackgroundPath(brandProfileId))
}

function getBrandIconPath(brandProfileId) {
  return `assets/brandprofiles/${brandProfileId}/icon.png`
}

function getBrandBackgroundPath(brandProfileId) {
  return `assets/brandprofiles/${brandProfileId}/background.jpg`
}

export async function processAndUploadBrandProfileImages({ iconUrl, backgroundUrl, brandProfileId }) {
  const processed = {}

  // console.log(iconUrl)
  if (iconUrl) {
    // If it starts with data: it has been updated from client
    // otherwise starts with https://<bucket n shit>
    if (iconUrl.startsWith("data:")) {
      try {
        const iconBuf = await dataUrlToBuffer(iconUrl)
        const croppedIcon = await cropIconTo64Png(iconBuf)
        const iconKey = getBrandIconPath(brandProfileId)
        await uploadBufferToS3({
          buffer: croppedIcon,
          key: iconKey,
          contentType: "image/png"
        })
        processed.iconUrl = getBrandIconUrl(brandProfileId) + "?" + Date.now()
      } catch (e) {
        console.error(e)
        throw new Error("Invalid icon image")
      }
    }
    else {
      processed.iconUrl = iconUrl
    }
  }
  else {
    await deleteObjectFromS3({ key: getBrandIconPath(brandProfileId) })
    processed.iconUrl = undefined
  }

  if (backgroundUrl) {
    // If it starts with data: it has been updated from client
    // otherwise starts with https://<bucket n shit>
    if (backgroundUrl.startsWith("data:")) {
      try {
        const bgBuf = await dataUrlToBuffer(backgroundUrl)
        const croppedBg = await cropBackgroundTo1920x1080(bgBuf)
        const bgKey = getBrandBackgroundPath(brandProfileId)
        await uploadBufferToS3({
          buffer: croppedBg,
          key: bgKey,
          contentType: "image/jpeg"
        })
        processed.backgroundUrl = getBrandBackgroundUrl(brandProfileId) + "?" + Date.now()
      } catch (e) {
        console.error(e)
        throw new Error("Invalid background image")
      }
    }
    else {
      processed.backgroundUrl = backgroundUrl
    }
  }
  else {
    await deleteObjectFromS3({ key: getBrandBackgroundPath(brandProfileId) })
    processed.backgroundUrl = undefined
  }

  return processed
}
