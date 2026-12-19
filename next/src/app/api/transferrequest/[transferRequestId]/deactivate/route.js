import { logRequestEvent, TEAM_EVENT } from "@/lib/server/mongoose/helpers/teamEvents"
import TransferRequest from "@/lib/server/mongoose/models/TransferRequest"
import { resp } from "@/lib/server/serverUtils"
import { useServerAuth } from "@/lib/server/wrappers/auth"
import { NextResponse } from "next/server"

export async function POST(req, { params }) {
  const auth = await useServerAuth()
  if (!auth) {
    return NextResponse.json(resp("Unauthorized"), { status: 401 })
  }
  const { user } = auth
  const { transferRequestId } = await params
  const transferRequest = await TransferRequest.findOne({ author: user._id, _id: { $eq: transferRequestId } })
  if (!transferRequest) {
    return NextResponse.json(resp("transfer request not found"), { status: 404 })
  }
  const result = await TransferRequest.updateOne(
    { _id: transferRequest._id, author: user._id, active: true },
    { $set: { active: false } }
  )
  if (result.modifiedCount) logRequestEvent(transferRequest, user, TEAM_EVENT.TRANSFER_REQUEST_DEACTIVATED)
  return NextResponse.json(resp({}))
}
