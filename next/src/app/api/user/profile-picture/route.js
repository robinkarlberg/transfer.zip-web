import { NextResponse } from "next/server"
import { z } from "zod"
import { PROFILE_PICTURE_MAX_BYTES, PROFILE_PICTURE_TYPES } from "@/lib/profilePicture"
import { deleteProfilePicture, prepareProfilePicture, uploadProfilePicture } from "@/lib/server/profilePictures"
import { resp } from "@/lib/server/serverUtils"
import { useServerAuth } from "@/lib/server/wrappers/auth"

const pictureSchema = z.file()
  .max(PROFILE_PICTURE_MAX_BYTES, "Profile pictures must be 5 MB or smaller")
  .mime(PROFILE_PICTURE_TYPES, "Choose a JPG, PNG, WebP or GIF image")

/** @param {import("next/server").NextRequest} req */
export async function PUT(req) {
  const auth = await useServerAuth()
  if (!auth) return NextResponse.json(resp("Unauthorized"), { status: 401 })

  // Leave room for the multipart headers while rejecting oversized uploads before parsing.
  if (Number(req.headers.get("content-length")) > PROFILE_PICTURE_MAX_BYTES + 64 * 1024) {
    return NextResponse.json(resp("Profile pictures must be 5 MB or smaller"), { status: 413 })
  }
  const data = await req.formData()
  const result = pictureSchema.safeParse(data.get("picture"))
  if (!result.success) return NextResponse.json(resp(result.error.issues[0].message), { status: 400 })

  let buffer
  try {
    buffer = await prepareProfilePicture(Buffer.from(await result.data.arrayBuffer()))
  } catch (err) {
    return NextResponse.json(resp(err.message), { status: 400 })
  }

  const { user } = auth
  user.profilePictureUrl = await uploadProfilePicture(user._id.toString(), buffer)
  await user.save()
  return NextResponse.json(resp({ user: user.toJsonAsClient() }))
}

export async function DELETE() {
  const auth = await useServerAuth()
  if (!auth) return NextResponse.json(resp("Unauthorized"), { status: 401 })

  const { user } = auth
  if (user.profilePictureUrl) {
    await deleteProfilePicture(user._id.toString())
    user.profilePictureUrl = undefined
    await user.save()
  }
  return NextResponse.json(resp({ user: user.toJsonAsClient() }))
}
