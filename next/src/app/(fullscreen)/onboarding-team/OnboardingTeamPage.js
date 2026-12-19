"use client"
import { useLanguage } from "@/context/LanguageContext"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, ImageIcon, Loader2, PlusIcon, SendIcon, UsersIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import Image from "next/image"
import { ROLES } from "@/lib/roles"
import {
  markTeamOnboarded,
  newBrandProfile,
  sendTeamInvite,
  updateTeam,
} from "@/lib/client/Api"

const NAME_MAX = 60
const ROLE_OPTIONS = [
  { id: ROLES.MEMBER, label: "Member" },
  { id: ROLES.ADMIN, label: "Admin" },
]

function StepIndicator({ step }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-6">
      {[1, 2, 3].map((i) => {
        const done = i < step
        const active = i === step
        return (
          <div key={i} className="flex items-center gap-2">
            <div
              className={
                "flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold " +
                (done
                  ? "bg-white text-primary-700"
                  : active
                    ? "bg-white text-primary-700 ring-2 ring-white/70"
                    : "bg-white/30 text-white")
              }
            >
              {done ? <CheckIcon size={14} /> : i}
            </div>
            {i < 3 && <div className={"w-8 h-px " + (done ? "bg-white" : "bg-white/40")} />}
          </div>
        )
      })}
    </div>
  )
}

function StepShell({ step, title, subtitle, children }) {
  return (
    <div className="w-full max-w-xl mx-auto fade-in-up-600">
      <StepIndicator step={step} />
      <div className="text-center text-white mb-6">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-2 text-white/80 text-base sm:text-lg">{subtitle}</p>}
      </div>
      <div className="bg-white rounded-xl p-5 sm:p-6 shadow-xl">{children}</div>
    </div>
  )
}

function NameStep({ initialName, onNext }) {
  const { t } = useLanguage()
  const [name, setName] = useState(initialName || "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const handleNext = async () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setError(t("Team name is required"))
      return
    }
    setSaving(true)
    setError("")
    try {
      await updateTeam({ name: trimmed })
      onNext(trimmed)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <StepShell
      step={1}
      title={t("What's your team called?")}
      subtitle={t("You can change this later.")}
    >
      <div className="space-y-4">
        <div>
          <Label htmlFor="team-name">{t("Team name")}</Label>
          <Input
            id="team-name"
            autoFocus
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleNext()
            }}
            placeholder={t("Acme Inc.")}
            className="mt-2"
            disabled={saving}
          />
          {error && <p className="text-xs text-red-500 mt-2">{error}</p>}
        </div>
        <div className="flex justify-end">
          <Button onClick={handleNext} disabled={saving || !name.trim()}>
            {saving && <Loader2 className="animate-spin" size={14} />}{t("Next")}</Button>
        </div>
      </div>
    </StepShell>
  )
}

const emptyInvite = () => ({ email: "", role: ROLES.MEMBER })

function InviteStep({ active, seats, memberCount, invites, onNext, onBack }) {
  const { t } = useLanguage()
  const router = useRouter()
  const [sent, setSent] = useState([])
  const [sending, setSending] = useState(false)
  const pending = new Map([...sent, ...invites].map(invite => [invite.email, invite]))
  const availableSeats = Math.max(0, seats - memberCount - pending.size)
  const [drafts, setDrafts] = useState(() => Array.from({ length: Math.min(2, availableSeats) }, emptyInvite))

  if (!active) return null

  const rows = drafts.slice(0, availableSeats)
  const emails = rows.map(row => row.email.trim().toLowerCase())
  const filledCount = emails.filter(Boolean).length
  const duplicates = emails.map((email, i) => {
    if (pending.has(email)) return t("Invitation already pending")
    if (email && emails.indexOf(email) !== i) return t("Duplicate email")
  })

  const updateRow = (i, patch) => {
    setDrafts(rows.map((row, index) => index === i ? { ...row, ...patch, error: "" } : row))
  }

  const removeRow = i => {
    setDrafts(rows.length === 1 ? [emptyInvite()] : rows.filter((_, index) => index !== i))
  }

  const handleSend = async () => {
    setSending(true)
    const results = await Promise.all(rows.map(async (row, i) => {
      const email = emails[i]
      if (!email) return row
      try {
        await sendTeamInvite(email, row.role, { onlyIfNew: true })
        return { email, role: row.role, sent: true }
      } catch (err) {
        return { ...row, error: err.message, code: err.code }
      }
    }))
    setSending(false)

    const delivered = results.filter(row => row.sent)
    const remaining = results.filter(row => !row.sent)
    if (delivered.length) {
      setSent(prev => [...prev, ...delivered])
      toast.success(t(delivered.length === 1 ? "1 invitation sent" : "{count} invitations sent", { count: delivered.length }))
    }
    if (remaining.some(row => row.code === "SEATS_FULL" || row.code === "INVITE_PENDING")) {
      router.refresh()
    }
    if (remaining.some(row => row.error)) {
      setDrafts(remaining)
      return
    }

    setDrafts(Array.from({ length: Math.min(2, availableSeats - delivered.length) }, emptyInvite))
    onNext()
  }

  const seatLabel = availableSeats === 0
    ? t("All seats in use")
    : t(availableSeats === 1 ? "1 seat available" : "{count} seats available", { count: availableSeats })

  return (
    <StepShell step={2} title={availableSeats ? t("Invite your teammates") : t("Your team")}>
      <div className="flex items-center justify-between gap-3 text-sm">
        <div className="flex items-center gap-2 font-medium text-gray-900" aria-live="polite">
          <UsersIcon size={17} className="text-primary-600" />
          {seatLabel}
        </div>
        <span className="shrink-0 text-gray-500 tabular-nums">
          {memberCount + pending.size}/{seats} <span className="max-[380px]:sr-only">{t("seats used")}</span>
        </span>
      </div>

      {pending.size > 0 && (
        <div className="mt-5">
          <h2 className="font-sans text-sm font-medium text-gray-600">{t("Pending invitations")}</h2>
          <ul className="mt-2 divide-y divide-gray-100 rounded-lg bg-gray-50 px-3">
            {Array.from(pending.values()).map(invite => (
              <li key={invite.email} className="flex items-center gap-2 py-3 text-sm">
                <CheckIcon size={16} className="shrink-0 text-primary-600" />
                <span className="min-w-0 flex-1 wrap-anywhere text-gray-900">{invite.email}</span>
                <span className="text-xs text-gray-600">{t(invite.role === ROLES.ADMIN ? "Admin" : "Member")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {rows.length > 0 && (
        <div className="mt-5">
          <div className="hidden sm:grid grid-cols-[1fr_8rem_2.25rem] gap-2 mb-2 text-sm font-medium text-gray-600">
            <span>{t("Email address")}</span>
            <span>{t("Role")}</span>
          </div>
          <div className="space-y-4 sm:space-y-3">
            {rows.map((row, i) => {
              const error = duplicates[i] || row.error
              return (
                <div key={i} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_8rem_2.25rem] gap-2 items-start border-t border-gray-100 pt-4 first:border-0 first:pt-0 sm:border-0 sm:pt-0">
                  <div className="col-span-2 sm:col-span-1 min-w-0">
                    <Input
                      type="email"
                      aria-label={t("Email address {number}", { number: i + 1 })}
                      aria-invalid={!!error}
                      aria-describedby={error ? "invite-error-" + i : undefined}
                      placeholder="name@company.com"
                      value={row.email}
                      onChange={e => updateRow(i, { email: e.target.value })}
                      disabled={sending}
                    />
                    {error && <p role="alert" id={"invite-error-" + i} className="mt-1.5 text-xs text-gray-700 wrap-anywhere">{error}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="sm:hidden text-sm text-gray-600">{t("Role")}</span>
                    <Select value={row.role} onValueChange={role => updateRow(i, { role })} disabled={sending}>
                      <SelectTrigger className="w-32" aria-label={t("Role {number}", { number: i + 1 })}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLE_OPTIONS.map(role => (
                          <SelectItem key={role.id} value={role.id}>{t(role.label)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeRow(i)}
                    disabled={sending || (rows.length === 1 && !row.email)}
                    aria-label={t("Remove row")}
                  >
                    <XIcon className="text-gray-500" />
                  </Button>
                </div>
              )
            })}
          </div>
          {rows.length < availableSeats && (
            <div className="mt-3">
              <Button variant="ghost" size="sm" onClick={() => setDrafts([...rows, emptyInvite()])} disabled={sending} className="text-primary">
                <PlusIcon /> {t("Add another")}
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between mt-5 border-t border-gray-100 pt-4">
        <Button variant="ghost" onClick={onBack} disabled={sending}>
          <ArrowLeftIcon /> <span className="max-[360px]:sr-only">{t("Back")}</span>
        </Button>
        {filledCount > 0 ? (
          <Button onClick={handleSend} disabled={sending || duplicates.some(Boolean)}>
            {sending ? <Loader2 className="animate-spin" /> : <SendIcon />}
            {t(filledCount === 1 ? "Send 1 invite" : "Send {count} invites", { count: filledCount })}
          </Button>
        ) : pending.size || !availableSeats ? (
          <Button onClick={onNext}>{t("Next")} <ArrowRightIcon /></Button>
        ) : (
          <Button variant="outline" onClick={onNext}>{t("Skip")}</Button>
        )}
      </div>
    </StepShell>
  )
}

function BrandStep({ defaultName, onBack, onFinish }) {
  const { t } = useLanguage()
  const [name, setName] = useState(defaultName || "")
  const [iconUrl, setIconUrl] = useState(null)
  const [backgroundUrl, setBackgroundUrl] = useState(null)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)

  const iconInputRef = useRef(null)
  const bgInputRef = useRef(null)

  const handleImageFile = (setter) => (e) => {
    const file = e.target.files && e.target.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setter(reader.result)
    reader.readAsDataURL(file)
  }

  const finalize = async ({ withProfile }) => {
    setSaving(true)
    setError("")
    try {
      // Mark onboarded first so a transient brand-profile failure on retry
      // can't double-create. If branding fails, the user lands on the admin
      // panel where they can set it up at their leisure.
      await markTeamOnboarded()
    } catch (err) {
      setError(err.message)
      setSaving(false)
      return
    }
    if (withProfile) {
      try {
        await newBrandProfile({ name: name.trim(), iconUrl, backgroundUrl })
      } catch (err) {
        toast.error(t("Couldn't save your brand profile: {0}. You can set it up later from Admin → Branding.", { "0": err.message }))
      }
    }
    onFinish()
  }

  const handleFinish = () => {
    const hasAny = name.trim() || iconUrl || backgroundUrl
    if (hasAny && !name.trim()) {
      setError(t("Add a brand name or skip this step"))
      return
    }
    finalize({ withProfile: !!name.trim() })
  }

  const handleSkip = () => finalize({ withProfile: false })

  return (
    <StepShell
      step={3}
      title={t("Brand your transfers")}
      subtitle={t("Optional. Show your logo and a background on share pages.")}
    >
      <form className="hidden">
        <input ref={iconInputRef} type="file" accept="image/*" onChange={handleImageFile(setIconUrl)} />
      </form>
      <form className="hidden">
        <input ref={bgInputRef} type="file" accept="image/*" onChange={handleImageFile(setBackgroundUrl)} />
      </form>

      <div className="space-y-5">
        <div>
          <Label htmlFor="brand-name">{t("Brand name")}</Label>
          <Input
            id="brand-name"
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("Acme Inc.")}
            disabled={saving}
            className="mt-2"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <Label>{t("Icon")}</Label>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => iconInputRef.current?.click()}
                disabled={saving}
                className="w-14 h-14 rounded-md border border-dashed border-gray-300 flex items-center justify-center text-gray-400 hover:bg-gray-50 overflow-hidden"
              >
                {iconUrl ? (
                  <Image alt={t("Icon")} width={56} height={56} src={iconUrl} className="object-cover" />
                ) : (
                  <ImageIcon size={20} />
                )}
              </button>
              {iconUrl && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setIconUrl(null)} disabled={saving}>{t("Remove")}</Button>
              )}
            </div>
          </div>

          <div>
            <Label>{t("Background")}</Label>
            <div className="mt-2">
              <button
                type="button"
                onClick={() => bgInputRef.current?.click()}
                disabled={saving}
                className="relative w-full h-24 rounded-md border border-dashed border-gray-300 flex items-center justify-center text-gray-400 hover:bg-gray-50 overflow-hidden"
              >
                {backgroundUrl ? (
                  <Image alt={t("Background")} fill src={backgroundUrl} className="object-cover" />
                ) : (
                  <span className="flex items-center gap-2 text-sm">
                    <ImageIcon size={16} /> {t("Pick image")}</span>
                )}
              </button>
              {backgroundUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setBackgroundUrl(null)}
                  disabled={saving}
                  className="mt-1"
                >{t("Remove")}</Button>
              )}
            </div>
          </div>
        </div>

        {error && <p className="text-xs text-red-500">{error}</p>}
      </div>

      <div className="flex justify-between mt-6">
        <Button variant="ghost" onClick={onBack} disabled={saving}>{t("Back")}</Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleSkip} disabled={saving}>{t("Skip & finish")}</Button>
          <Button onClick={handleFinish} disabled={saving}>
            {saving && <Loader2 className="animate-spin" size={14} />}{t("Finish")}</Button>
        </div>
      </div>
    </StepShell>
  )
}

export default function OnboardingTeamPage({ team, memberCount, invites }) {
  const [step, setStep] = useState(1)
  const [name, setName] = useState(team.name || "")

  const goFinish = () => {
    window.location.href = "/app/admin"
  }

  return (
    <>
      <div className="w-full h-screen overflow-hidden fixed grain bg-linear-to-b from-primary-700 to-primary-300 -z-10" />
      <div className="flex min-h-screen items-center justify-center px-6 py-12">
        {step === 1 && (
          <NameStep
            initialName={name}
            onNext={(saved) => {
              setName(saved)
              setStep(2)
            }}
          />
        )}
        <InviteStep
          active={step === 2}
          seats={team.seats || 0}
          memberCount={memberCount}
          invites={invites}
          onBack={() => setStep(1)}
          onNext={() => setStep(3)}
        />
        {step === 3 && (
          <BrandStep defaultName={name} onBack={() => setStep(2)} onFinish={goFinish} />
        )}
      </div>
    </>
  )
}
