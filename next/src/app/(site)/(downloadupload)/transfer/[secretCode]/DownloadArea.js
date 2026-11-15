"use client"
import { useLanguage } from "@/context/LanguageContext"
import { DownloadActions } from "@/components/DownloadCard"

import { getDownloadToken, registerTransferDownloaded, registerTransferViewed } from "@/lib/client/Api"
import { trackError } from "@/lib/client/errorTracking"
import { sleep } from "@/lib/utils"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

export default function DownloadArea({ secretCode, recipientToken }) {
  const { t } = useLanguage()
  const [loading, setLoading] = useState(false)
  const [formData, setFormData] = useState(undefined)
  const formRef = useRef(null)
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
      const { nodeUrl, token } = await getDownloadToken(secretCode)

      // const res = await signTransferDownload(nodeUrl, token)

      await registerTransferDownloaded(secretCode, recipientToken)
      setFormData({
        url: nodeUrl + "/download",
        token
      })
    }
    catch (err) {
      toast.error(err.message)
    }
    finally {
      await sleep(6000)
      setLoading(false)
    }
  }

  useEffect(() => {
    if (formData) {
      formRef.current.submit()
    }
  }, [formData])

  return (
    <>
      <form method={"POST"} action={formData?.url} ref={formRef} className="hidden">
        <input hidden name="token" value={formData?.token ?? ""} readOnly />
      </form>
      <DownloadActions t={t} loading={loading} onDownload={handleDownloadClicked} />
    </>
  )
}
