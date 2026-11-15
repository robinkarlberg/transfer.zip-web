"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ImageIcon, Loader2, PencilIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import ProfilePic from "@/components/ProfilePic"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useLanguage } from "@/context/LanguageContext"
import { deleteProfilePicture, putProfilePicture } from "@/lib/client/Api"
import { PROFILE_PICTURE_MAX_BYTES, PROFILE_PICTURE_TYPES } from "@/lib/profilePicture"

export default function ProfilePictureEditor({ user }) {
  const { t } = useLanguage()
  const router = useRouter()
  const inputRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [pictureUrl, setPictureUrl] = useState(user.profilePictureUrl)
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [removed, setRemoved] = useState(false)
  const [saving, setSaving] = useState(false)
  const name = user.fullName || user.email

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const changeOpen = nextOpen => {
    if (saving) return
    setOpen(nextOpen)
    setFile(null)
    setPreviewUrl(null)
    setRemoved(false)
  }

  const chooseFile = event => {
    const selected = event.target.files[0]
    event.target.value = ""
    if (!selected) return
    if (!PROFILE_PICTURE_TYPES.includes(selected.type)) {
      toast.error(t("Choose a JPG, PNG, WebP or GIF image"))
      return
    }
    if (selected.size > PROFILE_PICTURE_MAX_BYTES) {
      toast.error(t("Profile pictures must be 5 MB or smaller"))
      return
    }
    setFile(selected)
    setPreviewUrl(URL.createObjectURL(selected))
    setRemoved(false)
  }

  const save = async () => {
    setSaving(true)
    try {
      const result = removed ? await deleteProfilePicture() : await putProfilePicture(file)
      setPictureUrl(result.user.profilePictureUrl)
      setPreviewUrl(null)
      setFile(null)
      setOpen(false)
      toast.success(t(removed ? "Profile picture removed" : "Profile picture updated"))
      router.refresh()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const draftUrl = removed ? null : previewUrl || pictureUrl

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <div className="relative shrink-0">
        <ProfilePic size={48} name={name} src={pictureUrl} />
        <div className="absolute -right-2 -bottom-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <DialogTrigger asChild>
                <Button variant="outline" size="icon" className="rounded-full" aria-label={t("Edit profile picture")}>
                  <PencilIcon aria-hidden="true" />
                </Button>
              </DialogTrigger>
            </TooltipTrigger>
            <TooltipContent>{t("Edit profile picture")}</TooltipContent>
          </Tooltip>
        </div>
      </div>
      <DialogContent showCloseButton={!saving}>
        <DialogHeader icon={<ImageIcon />}>
          <DialogTitle>{t("Profile picture")}</DialogTitle>
          <DialogDescription>{t("JPG, PNG, WebP or GIF. Up to 5 MB.")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4" aria-busy={saving}>
          <ProfilePic name={name} src={draftUrl} size={128} />
          <div className="hidden">
            <Input ref={inputRef} type="file" accept={PROFILE_PICTURE_TYPES.join(",")} onChange={chooseFile} disabled={saving} aria-label={t("Choose picture")} />
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => inputRef.current.click()} disabled={saving}>
              <ImageIcon aria-hidden="true" />{t("Choose picture")}
            </Button>
            {draftUrl && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" disabled={saving} aria-label={t("Remove picture")} onClick={() => {
                    setRemoved(true)
                    setFile(null)
                    setPreviewUrl(null)
                  }}>
                    <Trash2Icon aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("Remove picture")}</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline" disabled={saving}>{t("Cancel")}</Button></DialogClose>
          <Button onClick={save} disabled={saving || (!file && !(removed && pictureUrl))}>
            {saving && <Loader2 className="animate-spin" aria-hidden="true" />}{t("Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
