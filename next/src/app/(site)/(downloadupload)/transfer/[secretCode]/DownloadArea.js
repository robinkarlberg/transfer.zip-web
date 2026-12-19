"use client"
import { useLanguage } from "@/context/LanguageContext"
import FilePreview from "./FilePreview"
import { DownloadActions } from "@/components/DownloadCard"

import { registerTransferViewed } from "@/lib/client/Api"
import { trackError } from "@/lib/client/errorTracking"
import { downloadTransfer } from "@/lib/client/download"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

export default function DownloadArea({ secretCode, recipientToken, previews }) {
  const { t } = useLanguage()
  const [loading, setLoading] = useState(false)
  const recordedView = useRef(null)

  useEffect(() => {
    const viewKey = `${secretCode}:${recipientToken || ""}`
    const recordView = () => {
      if (document.visibilityState !== "visible" || recordedView.current === viewKey) return
      recordedView.current = viewKey
      registerTransferViewed(secretCode, recipientToken).catch(err => {
        recordedView.current = null
        trackError("transfer.viewed", err)
      })
    }
    recordView()
    document.addEventListener("visibilitychange", recordView)
    return () => document.removeEventListener("visibilitychange", recordView)
  }, [secretCode, recipientToken])

  const handleDownloadClicked = async () => {
    setLoading(true)

    try {
      await downloadTransfer(secretCode, recipientToken)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  const preview = previews.length > 0 ? <FilePreview files={previews} secretCode={secretCode} /> : null
  return <DownloadActions t={t} loading={loading} onDownload={handleDownloadClicked} preview={preview} />
}
