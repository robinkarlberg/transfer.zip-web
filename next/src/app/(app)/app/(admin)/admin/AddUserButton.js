"use client"
import { useLanguage } from "@/context/LanguageContext"

import { useState } from "react"
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Plus, Loader2 } from "lucide-react"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { sendTeamInvite } from "@/lib/client/Api"
import { formatPrice } from "@/lib/billingCurrency"
import { ROLES } from "@/lib/roles"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

export default function AddUserButton({ isOwner, atCapacity }) {
  const { t } = useLanguage()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState("")
  const [role, setRole] = useState(ROLES.MEMBER)
  const [error, setError] = useState("")
  const [preview, setPreview] = useState(null)
  const [saving, setSaving] = useState(false)

  const reset = () => {
    setOpen(false)
    setEmail("")
    setRole(ROLES.MEMBER)
    setPreview(null)
    setError("")
  }

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError("")
    try {
      const result = await sendTeamInvite(email, role, { previewIfNeeded: isOwner, purchase: preview })
      if (result.preview) {
        setPreview(result.preview)
        if (preview) setError(t("Seat usage changed. Review the new total."))
        return
      }
      reset()
      toast.success(t("Invite sent"), { description: t("An invitation was sent to {0}", { "0": email }) })
      router.refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={next => {
      if (saving) return
      if (next) setOpen(true)
      else reset()
    }}>
      <DialogTrigger asChild>
        <Button variant="white"><Plus /> {t("Add user")}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{preview ? t("Confirm seat purchase") : t("Add a team member")}</DialogTitle>
          <DialogDescription>
            {preview ? t("Invite {email}", { email }) : t("Invite a teammate by email.")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <div className="grid gap-4 pb-4">
            {preview ? (
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
                <div className="flex justify-between gap-2 text-gray-600">
                  <span>{preview.additionalSeats} {t("additional")} {preview.additionalSeats === 1 ? t("seat") : t("seats")} ({preview.interval === "year" ? t("yearly") : t("monthly")})</span>
                  <span>{formatPrice(preview.unitAmount * preview.additionalSeats, preview.currency)}</span>
                </div>
                <div className="mt-2 flex justify-between font-semibold text-gray-900">
                  <span>{t("Due now (prorated)")}</span>
                  <span>{formatPrice(preview.amountDue, preview.currency)}</span>
                </div>
                <p className="mt-2 text-xs text-gray-600">{t("Charged to your card on file. Your subscription renews with")} {preview.targetQuantity} {t("seats.")}</p>
              </div>
            ) : (
              <>
                <div className="grid gap-2">
                  <Label htmlFor="new-user-email">{t("Email")}</Label>
                  <Input id="new-user-email" type="email" placeholder="name@company.com" required
                    value={email} onChange={event => setEmail(event.target.value)} disabled={saving} />
                  {atCapacity && <p className="text-sm text-gray-600">{t("Review the cost of additional seats before sending.")}</p>}
                </div>
                {isOwner && (
                  <div className="grid gap-2">
                    <Label htmlFor="new-user-role">{t("Role")}</Label>
                    <Select value={role} onValueChange={setRole} disabled={saving}>
                      <SelectTrigger id="new-user-role"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ROLES.MEMBER}>{t("Member")}</SelectItem>
                        <SelectItem value={ROLES.ADMIN}>{t("Admin")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </>
            )}
            {error && <p role="alert" className="text-sm text-gray-900">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => {
              if (preview) {
                setPreview(null)
                setError("")
              } else reset()
            }}>{preview ? t("Back") : t("Cancel")}</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" size={16} />}
              {preview ? t("Buy seats and invite") : atCapacity ? t("Continue") : t("Confirm")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
