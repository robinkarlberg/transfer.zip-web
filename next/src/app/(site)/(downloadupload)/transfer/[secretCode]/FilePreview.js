"use client"

import { useEffect, useState } from "react"
import { ArrowLeftIcon, EyeIcon, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { useLanguage } from "@/context/LanguageContext"
import { getFilePreview } from "@/lib/client/Api"
import { previewType } from "@/lib/filePreview"
import { humanFileSize } from "@/lib/transferUtils"

function FileContent({ secretCode, file }) {
  const { t } = useLanguage()
  const [content, setContent] = useState(null)
  const [error, setError] = useState("")
  const type = previewType(file)

  useEffect(() => {
    const controller = new AbortController()
    let url
    async function load() {
      const blob = await getFilePreview(secretCode, file.id, controller.signal)
      if (controller.signal.aborted) return
      if (type === "text/plain") {
        setContent(await blob.text())
      } else {
        url = URL.createObjectURL(blob.slice(0, blob.size, type))
        setContent(url)
      }
    }
    load().catch(err => {
      if (!controller.signal.aborted) setError(err.message)
    })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [secretCode, file.id, type])

  const unavailable = () => setError(t("Preview unavailable"))
  if (error) return <p role="alert" className="text-sm text-gray-600">{error}</p>
  if (content === null) return <Loader2 className="mx-auto animate-spin text-gray-500" aria-label={t("Loading...")} />
  if (type === "text/plain") return <pre className="max-h-[55dvh] overflow-auto whitespace-pre-wrap break-all rounded-xl bg-gray-50 p-4 text-sm">{content}</pre>
  if (type.startsWith("image/")) return <img src={content} alt={file.name} onError={unavailable} className="mx-auto max-h-[55dvh] rounded-xl object-contain" />
  if (type.startsWith("video/")) return <video src={content} controls playsInline onError={unavailable} className="max-h-[55dvh] w-full rounded-xl" />
  return <audio src={content} controls onError={unavailable} className="w-full" />
}

export default function FilePreview({ files, secretCode }) {
  const { t } = useLanguage()
  const [selected, setSelected] = useState(null)
  const file = files.length === 1 ? files[0] : selected
  return (
    <Dialog onOpenChange={open => { if (!open) setSelected(null) }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="lg" className="h-12 rounded-full"><EyeIcon />{t("Preview")}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle><span className="break-all">{file ? file.name : t("Preview")}</span></DialogTitle>
          <DialogDescription>{file ? humanFileSize(file.size, true, 1) : t("Choose a file to preview.")}</DialogDescription>
        </DialogHeader>
        {file ? (
          <div className="min-w-0 space-y-4">
            <FileContent key={file.id} file={file} secretCode={secretCode} />
            {files.length > 1 && <Button variant="secondary" onClick={() => setSelected(null)}><ArrowLeftIcon />{t("Back")}</Button>}
          </div>
        ) : (
          <ul className="min-w-0 max-h-[55dvh] divide-y divide-gray-100 overflow-auto">
            {files.map(item => (
              <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                <Button variant="ghost" className="min-w-0" onClick={() => setSelected(item)}>
                  <EyeIcon /><span className="truncate">{item.relativePath || item.name}</span>
                </Button>
                <span className="shrink-0 text-xs text-gray-500">{humanFileSize(item.size, true, 1)}</span>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
