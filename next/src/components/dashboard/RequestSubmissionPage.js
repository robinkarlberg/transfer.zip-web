"use client"
import { useLanguage } from "@/context/LanguageContext"

import { useEffect, useRef, useState } from "react"
import { ArrowDownIcon, CheckIcon, FileIcon, FilmIcon, ImageIcon, Loader2, MusicIcon, RotateCcwIcon, UserIcon } from "lucide-react"
import { toast } from "sonner"
import GenericPage from "./GenericPage"
import { Field, formatDate, Ticket } from "./TicketParts"
import { Button } from "@/components/ui/button"
import { getDownloadToken, registerTransferDownloaded, reviewRequestSubmission } from "@/lib/client/Api"
import { cn, humanTimeUntil, parseTransferExpiryDate } from "@/lib/utils"
import { humanFileSize } from "@/lib/transferUtils"

const FILES_SHOWN = 100

const iconFor = type => {
  if (!type) return FileIcon
  if (type.startsWith("image/")) return ImageIcon
  if (type.startsWith("video/")) return FilmIcon
  if (type.startsWith("audio/")) return MusicIcon
  return FileIcon
}

export default function RequestSubmissionPage({ request, submission: initialSubmission }) {
  const { t, language, locale } = useLanguage()
  const [submission, setSubmission] = useState(initialSubmission)
  const [fileLimit, setFileLimit] = useState(FILES_SHOWN)
  const [reviewing, setReviewing] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [download, setDownload] = useState(null)
  const formRef = useRef(null)

  const { name, email, message } = submission.submission
  const receivedAt = new Date(submission.receivedAt)
  const expiryDate = parseTransferExpiryDate(submission.expiresAt)
  const expired = expiryDate && expiryDate <= new Date()

  useEffect(() => {
    if (download) formRef.current.submit()
  }, [download])

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const { nodeUrl, token } = await getDownloadToken(submission.secretCode)
      await registerTransferDownloaded(submission.secretCode)
      setDownload({ url: `${nodeUrl}/download`, token })
    } catch (err) {
      toast.error(err.message)
    } finally {
      setDownloading(false)
    }
  }

  const handleReview = async () => {
    setReviewing(true)
    try {
      const { submission: updated } = await reviewRequestSubmission(request.id, submission.id, !submission.reviewedAt)
      setSubmission(updated)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setReviewing(false)
    }
  }

  const uploader = name || email || t("Anonymous uploader")

  return (
    <GenericPage title={uploader} parents={[
      { label: t("Requests"), href: "/app/requests" },
      { label: request.hasName ? request.name : t("Untitled Request"), href: `/app/requests/${request.id}` },
    ]}>
      {download && <form ref={formRef} method="POST" action={download.url} hidden>
        <input type="hidden" name="token" value={download.token} readOnly />
      </form>}
      <div className="space-y-4">
        <Ticket actions={<>
          <Button onClick={handleDownload} disabled={downloading || !!expired}>
            {downloading ? <Loader2 className="animate-spin" /> : <ArrowDownIcon />}{t("Download")}</Button>
          <Button variant="outline" onClick={handleReview} disabled={reviewing} aria-pressed={!!submission.reviewedAt}>
            {submission.reviewedAt ? <RotateCcwIcon /> : <CheckIcon />}
            {submission.reviewedAt ? t("Mark unreviewed") : t("Mark reviewed")}
          </Button>
        </>}>
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-50 text-sm font-semibold text-primary-600">
              {name || email ? (name || email)[0].toUpperCase() : <UserIcon size={16} />}
            </div>
            <div className="min-w-0">
              <p className="truncate text-lg font-bold text-gray-900">{uploader}</p>
              {name && email && <p className="truncate text-sm text-gray-500">{email}</p>}
            </div>
            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", submission.reviewedAt ? "bg-gray-100 text-gray-600" : "bg-primary-100 text-primary-700")}>
              {submission.reviewedAt ? t("Reviewed") : t("New")}
            </span>
          </div>

          <div className="mt-8 grid grid-cols-2">
            <Field label={t("Uploaded")} sub={receivedAt.toLocaleTimeString(locale, { timeStyle: "short" })} className="border-r border-b pr-5 pb-6">
              {formatDate(receivedAt, locale)}
            </Field>
            <Field
              label={t("Expires")}
              sub={expiryDate && (expired ? t("Expired") : t("in {0}", { "0": humanTimeUntil(expiryDate, language) }))}
              className="border-b pb-6 pl-5"
            >
              {expiryDate ? formatDate(expiryDate, locale) : t("Never")}
            </Field>
            <Field label={t("Files")} className="border-r pt-6 pr-5">
              {submission.files.length}
            </Field>
            <Field label={t("Size")} className="pt-6 pl-5">
              {humanFileSize(submission.size, true)}
            </Field>
          </div>
        </Ticket>

        {message && (
          <div className="rounded-xl bg-white p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-gray-900">{t("Message")}</h2>
            <p className="mt-2 text-sm break-words whitespace-pre-line text-gray-700">{message}</p>
          </div>
        )}

        <div className="rounded-xl bg-white p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-gray-900">{t("Files")}</h2>
          <ul className="mt-3 divide-y divide-gray-100">
            {submission.files.slice(0, fileLimit).map(file => {
              const Icon = iconFor(file.type)
              return (
                <li key={file.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-600">
                    <Icon size={16} />
                  </span>
                  <span className="min-w-0 flex-1 font-medium break-all text-gray-900">{file.relativePath || file.name}</span>
                  <span className="shrink-0 text-gray-500 tabular-nums">{humanFileSize(file.size, true)}</span>
                </li>
              )
            })}
          </ul>
          {submission.files.length > fileLimit && (
            <button type="button" onClick={() => setFileLimit(limit => limit + FILES_SHOWN)} className="mt-2 text-sm font-medium text-primary hover:text-primary-light">
              {t("Show more files")}
            </button>
          )}
        </div>
      </div>
    </GenericPage>
  )
}
