"use client"
import { useLanguage } from "@/context/LanguageContext"

import { cn, tryCopyToClipboard } from "@/lib/utils"
import { CheckIcon, ChevronDownIcon, CopyIcon, HexagonIcon } from "lucide-react"
import Image from "next/image"
import { useState } from "react"
import QRCode from "react-qr-code"
import { Button } from "../ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu"

import logo from "@/img/icon.png"

export const formatDate = (date, locale) => date.toLocaleDateString(locale, {
  month: "short",
  day: "numeric",
  year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
})

export function Field({ label, sub, className, children }) {
  return (
    <div className={cn("min-w-0 border-dashed border-gray-200", className)}>
      <p className="text-xs font-medium tracking-wide text-gray-500 uppercase">{label}</p>
      <div className="mt-1 wrap-anywhere font-heading text-xl font-bold text-gray-900 lg:text-2xl xl:text-3xl">{children}</div>
      {sub && <p className="mt-0.5 text-sm text-gray-500">{sub}</p>}
    </div>
  )
}

export function ValueButton({ Icon, children, ...props }) {
  return (
    <button type="button" className="group inline-flex max-w-full items-center gap-2 hover:text-primary disabled:pointer-events-none" {...props}>
      <span className="min-w-0 wrap-anywhere text-left">{children}</span>
      <Icon size={18} className="shrink-0 text-gray-400 group-hover:text-primary" />
    </button>
  )
}

function BrandMark({ profile, size }) {
  if (profile && !profile.iconUrl) return <HexagonIcon size={size} className="shrink-0 text-gray-400" />
  return <Image alt="" className="shrink-0 rounded-full" width={size} height={size} src={profile ? profile.iconUrl : logo} />
}

/** Calls onChange with a profile id, or "none" */
export function BrandPicker({ brandProfiles, brandProfile, value, onChange }) {
  const { t } = useLanguage()

  const row = (
    <span className="flex min-w-0 items-center gap-3">
      <BrandMark profile={brandProfile} size={32} />
      <span className="truncate text-lg font-bold text-gray-900">{brandProfile ? brandProfile.name : "Transfer.zip"}</span>
    </span>
  )
  if (brandProfiles.length === 0) return row

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="group -m-1.5 flex max-w-full items-center gap-2 self-start rounded-lg p-1.5 hover:bg-gray-50">
          {row}
          <ChevronDownIcon size={16} className="shrink-0 text-gray-400 group-hover:text-gray-600" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={value || "none"} onValueChange={onChange}>
          {brandProfiles.map(profile => (
            <DropdownMenuRadioItem key={profile.id} value={profile.id}>
              <BrandMark profile={profile} size={20} />
              {profile.name}
            </DropdownMenuRadioItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuRadioItem value="none">{t("No brand profile")}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function CopyLinkButton({ link }) {
  const { t } = useLanguage()
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    if (await tryCopyToClipboard(link)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <Button onClick={handleCopy}>
      {copied ? <CheckIcon /> : <CopyIcon />}
      {copied ? t("Copied") : t("Copy link")}
    </Button>
  )
}

/** Details on the left, a tear-off stub on the right with the actions, under a QR code when given a link */
export function Ticket({ link, actions, children }) {
  return (
    <div className="flex flex-col md:flex-row">
      <div className="ticket-cut-b md:ticket-cut-r flex min-w-0 flex-1 flex-col rounded-t-xl bg-white p-5 md:rounded-tr-none md:rounded-bl-xl sm:p-6">
        {children}
      </div>

      <div className="ticket-cut-t md:ticket-cut-l relative rounded-b-xl bg-white md:w-64 md:shrink-0 md:rounded-tr-xl md:rounded-bl-none">
        <div aria-hidden="true" className="absolute inset-x-4 top-0 border-t-2 border-dashed border-gray-300 md:inset-x-auto md:inset-y-4 md:left-0 md:border-t-0 md:border-l-2" />
        {/* Out of flow on desktop so the ticket's height comes from the details, and the QR fills what's left */}
        <div className={cn("flex flex-col gap-4 p-5 md:absolute md:inset-0 sm:p-6", !link && "md:justify-center")}>
          {link && <div className="hidden min-h-0 flex-1 md:block">
            <QRCode value={link} size={256} fgColor="#111827" style={{ width: "100%", height: "100%" }} />
          </div>}
          <div className="grid gap-2">
            {actions}
          </div>
        </div>
      </div>
    </div>
  )
}
