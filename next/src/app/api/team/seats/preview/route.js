import { NextResponse } from "next/server"
import { useServerAuth } from "@/lib/server/wrappers/auth"
import { previewSeatPurchase } from "@/lib/server/teamSeats"
import { logError } from "@/lib/server/errors"
import { ROLES } from "@/lib/roles"

export async function POST(req) {
  const auth = await useServerAuth()
  if (!auth || !auth.user) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
  }

  if (auth.user.role !== ROLES.OWNER) {
    return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))
  const count = body.count

  const { team } = auth
  if (!team || !team.users.some(id => id.equals(auth.user._id))) {
    return NextResponse.json({ success: false, message: "Team not found" }, { status: 404 })
  }

  try {
    const preview = await previewSeatPurchase(team, count)
    return NextResponse.json({ success: true, preview })
  } catch (err) {
    logError(err).forRoute("api/team/seats/preview/POST")
    return NextResponse.json({ success: false, message: err.message }, { status: 400 })
  }
}
