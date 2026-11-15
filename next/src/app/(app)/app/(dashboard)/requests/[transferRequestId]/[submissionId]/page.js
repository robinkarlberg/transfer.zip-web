import { notFound, redirect } from "next/navigation"
import mongoose from "mongoose"
import RequestSubmissionPage from "@/components/dashboard/RequestSubmissionPage"
import Transfer from "@/lib/server/mongoose/models/Transfer"
import TransferRequest from "@/lib/server/mongoose/models/TransferRequest"
import { useServerAuth } from "@/lib/server/wrappers/auth"

export default async function SubmissionPage({ params }) {
  const auth = await useServerAuth()
  if (!auth) redirect("/signin")
  const { transferRequestId, submissionId } = await params
  if (!mongoose.isObjectIdOrHexString(transferRequestId)) notFound()
  const request = await TransferRequest.findOne({ _id: transferRequestId, author: auth.user._id })
  if (!request) notFound()

  const transfer = mongoose.isObjectIdOrHexString(submissionId)
    ? await Transfer.findOne({ _id: submissionId, transferRequest: request._id, finishedUploading: true })
    : null
  // The request page explains that the submission is gone (expired links from notification emails land here)
  if (!transfer) redirect(`/app/requests/${transferRequestId}?submission=${encodeURIComponent(submissionId)}`)

  return <RequestSubmissionPage
    key={submissionId}
    request={await request.toJsonAsOwner()}
    submission={transfer.toJsonAsRequestOwner()}
  />
}
