"use client"

import { Facehash } from "facehash"
import Image from "next/image"
import { useState } from "react"

export default function ProfilePic({ name, src, size = 40 }) {
  const [failedSrc, setFailedSrc] = useState(null)

  if (src && src !== failedSrc) {
    return (
      <Image
        key={src}
        src={src}
        alt={name || ""}
        width={size}
        height={size}
        unoptimized
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
        onError={() => setFailedSrc(src)}
      />
    )
  }

  return (
    <div
      className="shrink-0 overflow-hidden rounded-full"
      style={{ width: size, height: size }}
    >
      <Facehash name={name || "anonymous"} size={size} className="bg-primary text-white" />
    </div>
  )
}
