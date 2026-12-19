"use client"
import { useLanguage } from "@/context/LanguageContext"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteTeamInvite, deleteUser, sendTeamInvite, updateUserRole } from "@/lib/client/Api";
import { ROLES } from "@/lib/roles";
import { capitalizeFirstLetter } from "@/lib/utils";
import { ArrowRightIcon, EllipsisVerticalIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import ProfilePic from "@/components/ProfilePic";

function Entry({ user, currentUser, onDeleteUser, onUpdateRole }) {
  const { t } = useLanguage()
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const isOwner = user.role === ROLES.OWNER
  const currIsOwner = currentUser.role === ROLES.OWNER
  const isSelf = currentUser.id === user.id
  const showTransferCount = currIsOwner && user.activeTransferCount > 0

  return (
    <li className="flex items-center gap-3 rounded-lg border bg-white p-3 transition hover:bg-gray-50">
      <ProfilePic name={user.fullName || user.email} src={user.profilePictureUrl} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
        <div className="min-w-0 flex-1">
          <div className="wrap-anywhere font-semibold text-gray-900">
            {user.fullName || user.email}
            {isSelf && <span className="ml-2 font-normal text-gray-500">{t("(you)")}</span>}
          </div>
          {user.fullName && <div className="wrap-anywhere text-sm text-gray-500">{user.email}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={"rounded-full px-2 py-0.5 text-xs font-medium " + (isOwner ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-700")}>
            {t(capitalizeFirstLetter(user.role))}
          </span>
          {showTransferCount && (
            <Link href={`/app/admin/transfers?author=${user.id}`} className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-gray-900">
              {user.activeTransferCount} {user.activeTransferCount === 1 ? t("transfer") : t("transfers")}
              <ArrowRightIcon size={12} />
            </Link>
          )}
        </div>
      </div>
      {currIsOwner && !isOwner && !isSelf && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t("Manage {email}", { email: user.email })}><EllipsisVerticalIcon /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onUpdateRole(user)}>
              {user.role === ROLES.ADMIN ? t("Demote to Member") : t("Promote to Admin")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setShowDeleteModal(true)} variant="destructive">{t("Remove")}</DropdownMenuItem>
          </DropdownMenuContent>
          {showDeleteModal && (
            <Dialog open={showDeleteModal} onOpenChange={setShowDeleteModal}>
              <DialogContent className="sm:max-w-md">
                <DialogHeader variant="destructive">
                  <DialogTitle>{t("Remove User")} {user.email} </DialogTitle>
                  <DialogDescription>{t("They will lose team access. Their team transfers and requests will stay with you.")}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowDeleteModal(false)}>{t("Cancel")}</Button>
                  <Button type="button" className="bg-red-600 text-white hover:bg-red-700" onClick={() => {
                    onDeleteUser(user)
                    setShowDeleteModal(false)
                  }}>{t("Remove")}</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </DropdownMenu>
      )}
    </li>
  )
}

function InviteEntry({ invite, isOwner }) {
  const { t } = useLanguage()
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [resending, setResending] = useState(false)
  const router = useRouter()

  const handleDeleteInvite = async (_id) => {
    try {
      await deleteTeamInvite(_id)
      router.refresh()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleResendInvite = async () => {
    setResending(true)
    try {
      await sendTeamInvite(invite.email, invite.role)
      toast.success(t("Invite resent"), { description: t("A new invitation was sent to {0}", { "0": invite.email }) })
      router.refresh()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setResending(false)
    }
  }

  return (
    <li className="flex items-center gap-3 rounded-lg border border-dashed p-3">
      <ProfilePic name={invite.email} />
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
        <span className="wrap-anywhere text-sm text-gray-600">{invite.email}</span>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">{t("Pending")} · {t(capitalizeFirstLetter(invite.role))}</span>
      </div>
      {(isOwner || invite.role === ROLES.MEMBER) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t("Manage {email}", { email: invite.email })}><EllipsisVerticalIcon /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem disabled={resending} onClick={handleResendInvite}>
              {resending ? t("Resending...") : t("Resend invite")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setShowDeleteModal(true)} className="text-destructive">{t("Delete")}</DropdownMenuItem>
          </DropdownMenuContent>
          {showDeleteModal && (
            <Dialog open={showDeleteModal} onOpenChange={setShowDeleteModal}>
              <DialogContent className="sm:max-w-md">
                <DialogHeader variant="destructive">
                  <DialogTitle>{t("Delete Invite to")} {invite.email} </DialogTitle>
                  <DialogDescription>{t("Are you sure you want to delete this invite? This action cannot be undone.")}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setShowDeleteModal(false)}>{t("Cancel")}</Button>
                  <Button type="button" className="bg-red-600 text-white hover:bg-red-700" onClick={() => {
                    handleDeleteInvite(invite.id)
                    setShowDeleteModal(false)
                  }}>{t("Delete")}</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </DropdownMenu>
      )}
    </li>
  )
}

export default function UserList({ user, users, invites }) {
  const { t } = useLanguage()
  const router = useRouter()

  const handleDeleteUser = async (targetUser) => {
    try {
      await deleteUser(targetUser.id)
      toast.success(t("User removed"))
      router.refresh()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleUpdateRole = async (targetUser) => {
    const nextRole = targetUser.role === ROLES.ADMIN ? ROLES.MEMBER : ROLES.ADMIN
    try {
      await updateUserRole(targetUser.id, nextRole)
      toast.success(t("Role updated"))
      router.refresh()
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <ul className="space-y-2">
      {users.flat().map(listUser => (
        <Entry
          key={listUser.email}
          user={listUser}
          currentUser={user}
          onDeleteUser={handleDeleteUser}
          onUpdateRole={handleUpdateRole}
        />
      ))}
      {invites.map(invite => (
        <InviteEntry key={invite.email} invite={invite} isOwner={user.role === ROLES.OWNER} />
      ))}
    </ul>
  )
}
