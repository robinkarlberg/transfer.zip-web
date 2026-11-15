"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowDownToLineIcon, BellRingIcon, EyeIcon, MailIcon } from "lucide-react"
import { useLanguage } from "@/context/LanguageContext"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { sendTransferReminder } from "@/lib/client/Api"
import { REMINDER_COOLDOWN_MS } from "@/lib/transferNotifications"
import { toast } from "sonner"

function Activity({ icon: Icon, time, label, pending, locale }) {
  return (
    <div className="flex items-start gap-2">
      <Icon aria-hidden="true" size={16} className={`mt-0.5 shrink-0 ${time ? "text-primary-600" : "text-gray-400"}`} />
      <div className="min-w-0">
        <p className={time ? "font-medium text-gray-900" : "text-gray-500"}>{time ? label : pending}</p>
        {time && <time dateTime={new Date(time).toISOString()} className="mt-0.5 block text-xs text-gray-500">
          {new Date(time).toLocaleString(locale, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
        </time>}
      </div>
    </div>
  )
}

export default function TransferRecipientsDialog({ open, onOpenChange, onForward, recipients, transferId, expiresAt, finishedUploading }) {
  const { t, locale } = useLanguage()
  const router = useRouter()
  const viewed = recipients.filter(entry => entry.viewedAt).length
  const downloaded = recipients.filter(entry => entry.downloadedAt).length
  const [sendingEmail, setSendingEmail] = useState(null)
  const [queued, setQueued] = useState({})
  const [now, setNow] = useState(() => Date.now())
  const active = finishedUploading && (!expiresAt || new Date(expiresAt).getTime() > now)

  useEffect(() => {
    if (!open) return
    router.refresh()
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [open, router])

  const remind = async email => {
    setSendingEmail(email)
    try {
      await sendTransferReminder(transferId, email)
      setQueued(current => ({ ...current, [email]: Date.now() }))
      toast.success(t("Reminder queued"))
      router.refresh()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSendingEmail(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onOpenAutoFocus={event => {
        event.preventDefault()
        event.currentTarget.focus()
      }}>
        <DialogHeader icon={<MailIcon />}>
          <DialogTitle>{t("Recipients")}</DialogTitle>
          <DialogDescription>{t("{viewed} of {total} viewed · {downloaded} downloaded", { viewed, total: recipients.length, downloaded })}</DialogDescription>
        </DialogHeader>
        <ul className="max-h-72 divide-y divide-gray-100 overflow-y-auto text-sm">
          {recipients.map(entry => {
            const lastReminder = Math.max(queued[entry.email] || 0, Number(new Date(entry.lastReminderAt)), Number(new Date(entry.lastReminderSentAt)))
            const cooldown = lastReminder > 0 && now < lastReminder + REMINDER_COOLDOWN_MS
            const reminderLabel = cooldown ? t("A reminder was requested in the last 24 hours") : t("Email a reminder with the download link")
            return <li key={entry.email} className="py-4 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-all font-medium text-gray-900">{entry.email}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {t("Sent")} {new Date(entry.time).toLocaleString(locale, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
                {active && !entry.downloadedAt && <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={cooldown ? 0 : undefined}>
                      <Button size="icon" variant="ghost" aria-label={t("Send reminder to {email}", { email: entry.email })}
                        disabled={cooldown || sendingEmail !== null} onClick={() => remind(entry.email)}>
                        <BellRingIcon aria-hidden="true" />
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{sendingEmail === entry.email ? t("Queuing reminder...") : reminderLabel}</TooltipContent>
                </Tooltip>}
              </div>
              {lastReminder > 0 && <p className="mt-1 text-xs text-gray-500">
                {entry.lastReminderSentAt && new Date(entry.lastReminderSentAt).getTime() >= Math.max(queued[entry.email] || 0, new Date(entry.lastReminderAt).getTime())
                  ? t("Last reminder sent {date}", { date: new Date(entry.lastReminderSentAt).toLocaleString(locale) })
                  : t("Last reminder requested {date}", { date: new Date(lastReminder).toLocaleString(locale) })}
              </p>}
              {entry.trackingEnabled && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <Activity icon={EyeIcon} time={entry.viewedAt} label={t("Viewed")} pending={t("Not viewed")} locale={locale} />
                  <Activity icon={ArrowDownToLineIcon} time={entry.downloadedAt} label={t("Downloaded")} pending={t("Not downloaded")} locale={locale} />
                </div>
              )}
            </li>
          })}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onForward}>
            <MailIcon aria-hidden="true" />{t("Forward")}
          </Button>
          <Button onClick={() => onOpenChange(false)}>{t("Close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
