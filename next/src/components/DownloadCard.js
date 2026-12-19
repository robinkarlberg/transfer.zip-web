import { formatCount, groupFilesByFolder, humanFileSize } from "@/lib/transferUtils"
import { ArrowDownIcon, EyeIcon, FileIcon, FilmIcon, FolderIcon, ImageIcon, Loader2, MusicIcon } from "lucide-react"
import ProfilePic from "@/components/ProfilePic"

const ENTRIES_LISTED = 50

const iconFor = type => {
  if (!type) return FileIcon
  if (type.startsWith("image/")) return ImageIcon
  if (type.startsWith("video/")) return FilmIcon
  if (type.startsWith("audio/")) return MusicIcon
  return FileIcon
}

export function DownloadActions({ t, loading = false, onDownload, preview }) {
  return (
    <div className="mt-4 flex gap-2">
      {onDownload ? preview : (
        <button disabled type="button" className="inline-flex h-12 items-center gap-2 rounded-full px-5 font-semibold text-gray-400 ring-1 ring-gray-200">
          <EyeIcon size={18} /> {t("Preview")}
        </button>
      )}
      <button
        type="button"
        disabled={loading}
        onClick={onDownload}
        className="inline-flex h-12 grow items-center justify-center gap-2 rounded-full bg-primary font-semibold text-white transition hover:bg-primary-light active:scale-[0.99] disabled:bg-primary-light"
      >
        {loading ? <Loader2 size={18} className="animate-spin" /> : <ArrowDownIcon size={18} />}
        {loading ? t("Starting download") : t("Download")}
      </button>
    </div>
  )
}

export default function DownloadCard({ name, description, sender, files, size, expiry, language, t, headingAs: Heading = "h1", children }) {
  const locale = language === "sv" ? "sv-SE" : "en-US"
  const fileCount = files.length
  const entries = groupFilesByFolder(files).slice(0, ENTRIES_LISTED)
  const unlistedCount = fileCount - entries.reduce((total, entry) => total + entry.count, 0)

  return (
    <div className="w-full max-w-md animate-poof-in rounded-[32px] bg-white p-2 shadow-2xl motion-reduce:animate-none sm:rounded-[36px] sm:p-3">
      <div className="px-2 pt-3 pb-1 sm:pt-4">
        {sender && (sender.fullName || sender.profilePictureUrl) && (
          <div className="mb-4 flex items-center gap-2.5">
            <ProfilePic name={sender.fullName} src={sender.profilePictureUrl} size={32} />
            <span className="truncate text-sm text-gray-600">{sender.fullName ? t("From {name}", { name: sender.fullName }) : t("Sender")}</span>
          </div>
        )}
        <Heading className="text-2xl font-bold tracking-tight break-words text-gray-900 sm:text-3xl">{name || t("You've got files")}</Heading>
        {description && <p className="mt-2 whitespace-pre-line break-words text-gray-500">{description}</p>}
      </div>
      <ul className="mt-2 max-h-72 overflow-y-auto">
        {entries.map(entry => {
          const Icon = entry.folder ? FolderIcon : iconFor(entry.type)
          return (
            <li key={entry.key} className="flex items-center gap-3 py-2 pr-1 pl-2">
              <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-600">
                <Icon size={18} />
              </div>
              <div className="min-w-0 grow">
                <p className="truncate text-sm font-medium text-gray-900">{entry.name}</p>
                <p className="text-xs text-gray-500">
                  {entry.folder && `${formatCount(entry.count, t("file"), t("files"), locale)} · `}{humanFileSize(entry.size, true, 1)}
                </p>
              </div>
            </li>
          )
        })}
        {unlistedCount > 0 && <li className="px-2 py-2 text-sm text-gray-500">{t("and")} {t("{count} more files", { count: unlistedCount })}</li>}
      </ul>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-gray-100 px-2 pt-3 text-sm text-gray-500">
        <span>{formatCount(fileCount, t("file"), t("files"), locale)} · {humanFileSize(size, true, 1)}</span>
        {expiry && <span>{expiry}</span>}
      </div>
      {children}
    </div>
  )
}
