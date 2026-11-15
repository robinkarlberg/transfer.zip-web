import "server-only"
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3"

const cachedS3 = global.s3 || (global.s3 = { client: null })

function getS3Client() {
  if (!cachedS3.client) {
    cachedS3.client = new S3Client({
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      },
    })
  }
  return cachedS3.client
}

/** @typedef {{ buffer: Buffer, key: string, contentType: string, cacheControl?: string }} PublicAssetUpload */

/** @param {PublicAssetUpload} options */
export async function uploadBufferToS3({ buffer, key, contentType, cacheControl }) {
  await getS3Client().send(new PutObjectCommand({
    Bucket: process.env.S3_BUCKET_NAME,
    Key: key,
    Body: buffer,
    ContentType: contentType,
    CacheControl: cacheControl,
  }))
}

/** @param {{ key: string }} options */
export async function deleteObjectFromS3({ key }) {
  await getS3Client().send(new DeleteObjectCommand({
    Bucket: process.env.S3_BUCKET_NAME,
    Key: key,
  }))
}

export function getPublicAssetUrl(key) {
  const baseUrl = process.env.S3_PUBLIC_URL || `${process.env.S3_ENDPOINT}/${process.env.S3_BUCKET_NAME}`
  return `${baseUrl.replace(/\/+$/, "")}/${key}`
}
