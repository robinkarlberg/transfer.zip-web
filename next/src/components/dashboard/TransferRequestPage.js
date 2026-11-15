"use client"
import { useLanguage } from "@/context/LanguageContext"

import { useEffect, useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ChevronDownIcon, ChevronRightIcon, EyeIcon, RotateCcwIcon, UserIcon } from "lucide-react"
import { toast } from "sonner"
import GenericPage from "./GenericPage"
import { BrandPicker, CopyLinkButton, Field, formatDate, Ticket, ValueButton } from "./TicketParts"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { FlightScene } from "@/components/quick/TransferParts"
import { activateTransferRequest, deactivateTransferRequest, getRequestSubmissions, putTransferRequest } from "@/lib/client/Api"
import { cn, humanTimeUntil, parseTransferExpiryDate } from "@/lib/utils"
import { formatCount, humanFileSize } from "@/lib/transferUtils"

const dateTime = (value, locale) => new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })

function SubmissionRow({ requestId, transfer }) {
  const { t, language, locale } = useLanguage()
  const expiryDate = parseTransferExpiryDate(transfer.expiresAt)
  const expired = expiryDate && expiryDate <= new Date()

  return (
    <Link href={`/app/requests/${requestId}/${transfer.id}`} className="group flex items-center gap-3 rounded-lg border border-gray-200 p-4 hover:bg-gray-50">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-gray-900">{formatCount(transfer.files.length, t("file"), t("files"), locale)} <span className="font-normal text-gray-500">· {humanFileSize(transfer.size, true)}</span></p>
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", transfer.reviewedAt ? "bg-gray-100 text-gray-600" : "bg-primary-100 text-primary-700")}>
            {transfer.reviewedAt ? t("Reviewed") : t("New")}
          </span>
        </div>
        <p className="mt-0.5 text-sm text-balance text-gray-500">{t("Uploaded")} {dateTime(transfer.receivedAt, locale)}{expiryDate && (expired ? t(" · Expired") : t(" · Expires in {0}", { "0": humanTimeUntil(expiryDate, language) }))}</p>
      </div>
      <ChevronRightIcon size={18} className="shrink-0 text-gray-400 group-hover:text-gray-600" />
    </Link>
  )
}

function Empty({ scene, title, children }) {
  return (
    <div className="px-4 py-10 text-center">
      {scene && <div className="mx-auto mb-6 max-w-sm">{scene}</div>}
      <p className="text-lg font-semibold text-gray-900">{title}</p>
      {children && <p className="mt-1 text-sm text-gray-500">{children}</p>}
    </div>
  )
}

export default function TransferRequestPage({ transferRequest, brandProfiles, initialData, missingSubmission }) {
  const { t, locale } = useLanguage()
  const router = useRouter()
  const [request, setRequest] = useState(transferRequest)
  const [submissions, setSubmissions] = useState(initialData.submissions)
  const [nextCursor, setNextCursor] = useState(initialData.nextCursor)
  const [onlyUnreviewed, setOnlyUnreviewed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [refreshing, startRefresh] = useTransition()

  useEffect(() => {
    setRequest(transferRequest)
    setSubmissions(initialData.submissions)
    setNextCursor(initialData.nextCursor)
  }, [transferRequest, initialData])

  const groups = useMemo(() => {
    const people = new Map()
    for (const transfer of submissions) {
      if (onlyUnreviewed && transfer.reviewedAt) continue
      const { name, email } = transfer.submission
      const key = email ? `email:${email.toLowerCase()}` : name ? `name:${name.toLowerCase()}` : transfer.id
      if (!people.has(key)) people.set(key, { key, name, email, transfers: [] })
      people.get(key).transfers.push(transfer)
    }
    return [...people.values()]
  }, [submissions, onlyUnreviewed])

  const updateSettings = async (settings, message) => {
    setSaving(true)
    try {
      const { transferRequest: updated } = await putTransferRequest(request.id, settings)
      setRequest(updated)
      toast.success(message)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  // Radix radio groups also fire when the checked item is picked again
  const handleIdentification = value => {
    const requireIdentification = value === "required"
    if (requireIdentification !== request.requireIdentification) updateSettings({ requireIdentification }, t("Upload requirements updated"))
  }

  const handleBrandChange = value => {
    if (value !== (request.brandProfileId || "none")) updateSettings({ brandProfileId: value === "none" ? null : value }, t("Brand profile updated"))
  }

  const handleStatus = async value => {
    const active = value === "open"
    if (active === request.active) return
    setSaving(true)
    try {
      if (active) await activateTransferRequest(request.id)
      else await deactivateTransferRequest(request.id)
      setRequest(current => ({ ...current, active }))
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleLoadMore = async () => {
    setLoadingMore(true)
    try {
      const page = await getRequestSubmissions(request.id, nextCursor)
      setSubmissions(current => {
        const ids = new Set(current.map(submission => submission.id))
        return [...current, ...page.submissions.filter(submission => !ids.has(submission.id))]
      })
      setNextCursor(page.nextCursor)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoadingMore(false)
    }
  }

  const { unreviewed } = initialData
  const brandProfile = brandProfiles.find(profile => profile.id === request.brandProfileId)
  const count = value => <span className="text-gray-500 tabular-nums">{value}</span>

  return (
    <GenericPage category="Requests" title={request.hasName ? request.name : t("Untitled Request")} side={<span>{t("Created")} {new Date(request.createdAt).toLocaleDateString(locale)}</span>}>
      <div className="space-y-4">
        <Ticket link={request.uploadUrl} actions={<>
          <CopyLinkButton link={request.uploadUrl} />
          <Button asChild variant="outline"><a href={request.uploadUrl} target="_blank" rel="noreferrer"><EyeIcon />{t("Preview")}</a></Button>
        </>}>
          <BrandPicker brandProfiles={brandProfiles} brandProfile={brandProfile} value={request.brandProfileId} onChange={handleBrandChange} />

          <div className="mt-8 grid grid-cols-2">
            <Field label={t("Status")} className="border-r border-b pr-5 pb-6">
              <DropdownMenu>
                <DropdownMenuTrigger asChild disabled={saving}>
                  <ValueButton Icon={ChevronDownIcon}>{request.active ? t("Open") : t("Closed")}</ValueButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuRadioGroup value={request.active ? "open" : "closed"} onValueChange={handleStatus}>
                    <DropdownMenuRadioItem value="open">{t("Open")}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="closed">{t("Closed")}</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </Field>
            <Field label={t("Submissions")} sub={unreviewed > 0 && t("{0} unreviewed", { "0": unreviewed })} className="border-b pb-6 pl-5">
              {initialData.total}
            </Field>
            <Field label={t("Name and email")} className="border-r pt-6 pr-5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild disabled={saving}>
                  <ValueButton Icon={ChevronDownIcon}>{request.requireIdentification ? t("Required") : t("Optional")}</ValueButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuRadioGroup value={request.requireIdentification ? "required" : "optional"} onValueChange={handleIdentification}>
                    <DropdownMenuRadioItem value="required">{t("Required")}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="optional">{t("Optional")}</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </Field>
            <Field label={t("Last upload")} className="pt-6 pl-5">
              {submissions.length > 0 ? formatDate(new Date(submissions[0].receivedAt), locale) : t("None yet")}
            </Field>
          </div>
        </Ticket>

        {request.description && (
          <div className="rounded-xl bg-white p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-gray-900">{t("Message")}</h2>
            <p className="mt-2 text-sm break-words whitespace-pre-line text-gray-700">{request.description}</p>
          </div>
        )}

        <div className="rounded-xl bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 className="text-lg font-semibold text-gray-900">{t("Submissions")}</h2>
            <div className="-mr-2.5 flex items-center gap-1">
              <Button variant={onlyUnreviewed ? "ghost" : "secondary"} aria-pressed={!onlyUnreviewed} onClick={() => setOnlyUnreviewed(false)}>{t("All")} {count(initialData.total)}</Button>
              <Button variant={onlyUnreviewed ? "secondary" : "ghost"} aria-pressed={onlyUnreviewed} onClick={() => setOnlyUnreviewed(true)}>{t("Unreviewed")} {count(unreviewed)}</Button>
              <Button variant="ghost" size="icon" onClick={() => startRefresh(() => router.refresh())} disabled={refreshing} aria-label={t("Refresh submissions")}><RotateCcwIcon /></Button>
            </div>
          </div>
          {missingSubmission && <p role="status" className="mt-5 rounded-lg bg-gray-100 px-4 py-3 text-sm text-gray-600">{t("That submission is no longer available.")}</p>}
          {groups.length > 0 ? (
            <div className="mt-5 space-y-6">
              {groups.map(group => (
                <section key={group.key}>
                  <div className="flex items-center gap-3">
                    <div className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-50 text-sm font-semibold text-primary-600">
                      {group.name || group.email ? (group.name || group.email)[0].toUpperCase() : <UserIcon size={16} />}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold break-words text-gray-900">{group.name || group.email || t("Anonymous uploader")}</h3>
                      {group.name && group.email && <p className="text-sm break-all text-gray-500">{group.email}</p>}
                    </div>
                  </div>
                  <div className="mt-3 space-y-2">
                    {group.transfers.map(transfer => <SubmissionRow key={transfer.id} requestId={request.id} transfer={transfer} />)}
                  </div>
                </section>
              ))}
            </div>
          ) : initialData.total === 0 ? <Empty scene={<FlightScene progress={0} hovering />} title={t("No submissions yet")}>{t("Share the request link to receive files.")}</Empty>
            : nextCursor ? <Empty title={t("No unreviewed submissions on this page")}>{t("Load more to continue.")}</Empty>
              : <Empty scene={<FlightScene progress={1} landed />} title={t("All submissions have been reviewed")} />}
          {nextCursor && (
            <div className="mt-5 flex justify-center">
              <Button variant="outline" onClick={handleLoadMore} disabled={loadingMore}>{loadingMore ? t("Loading...") : t("Load more submissions")}</Button>
            </div>
          )}
        </div>
      </div>
    </GenericPage>
  )
}
