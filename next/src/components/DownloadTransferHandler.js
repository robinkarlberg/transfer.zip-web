"use client"

import { forwardRef, useImperativeHandle } from "react"
import { downloadTransfer } from "@/lib/client/download"

const DownloadTransferHandler = forwardRef(function DownloadTransferHandler({ secretCode }, ref) {
  useImperativeHandle(ref, () => ({ download: () => downloadTransfer(secretCode) }), [secretCode])
  return null
})

export default DownloadTransferHandler
