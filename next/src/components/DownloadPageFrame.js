import BrandHeader from "@/app/(site)/(downloadupload)/BrandHeader"
import clouds from "@/img/download-clouds.png"
import { cn } from "@/lib/utils"
import Image from "next/image"

export default function DownloadPageFrame({ brandProfile, header, backgroundAlt, className, children }) {
  return (
    <div className={cn("relative isolate grid min-h-svh grid-cols-1 place-items-center px-4 pt-28 pb-16", className)}>
      {brandProfile ? <BrandHeader brandProfile={brandProfile} /> : header}
      {brandProfile && brandProfile.backgroundUrl ? (
        <Image
          fill
          alt={backgroundAlt}
          className="-z-10 object-center object-cover pointer-events-none"
          src={brandProfile.backgroundUrl}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden bg-linear-to-b from-primary-600 to-primary-300">
          <div className="absolute inset-x-0 top-0 h-[115%] sm:h-[135%]">
            <Image fill priority alt="" src={clouds} className="object-cover object-bottom" />
          </div>
          <div className="absolute inset-x-0 bottom-0 h-1/5 bg-linear-to-b from-transparent to-white" />
        </div>
      )}
      {children}
    </div>
  )
}
