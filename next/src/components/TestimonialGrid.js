import { englishLandingText } from "@/lib/landing/en";
import Image from "next/image"
import { connection } from "next/server"
import copenhagenPrideLogo from "@/img/testimonials/copenhagen-pride.png"
import trueSwingLogo from "@/img/testimonials/true-swing.png"
import rampLogo from "@/img/testimonials/ramp.svg"
import informaLogo from "@/img/testimonials/informa.png"
import geosyntecLogo from "@/img/testimonials/geosyntec.svg"
import alphaDogGamesLogo from "@/img/testimonials/alpha-dog-games.png"
import liveeoLogo from "@/img/testimonials/liveeo.svg"
import alphaFoundationsLogo from "@/img/testimonials/alpha-foundations.png"
import canstarLogo from "@/img/testimonials/canstar.png"
import andersenNielsenLogo from "@/img/testimonials/andersen-nielsen.svg"

const logos = [
  { name: "Copenhagen Pride", src: copenhagenPrideLogo, href: "https://www.copenhagenpride.dk", className: "h-24", filter: "filter-none" },
  // { name: "True Swing", src: trueSwingLogo, href: "https://trueswing.se/", className: "h-14" }, // avkommentera när han skaffar AB
  { name: "Ramp", src: rampLogo, href: "https://ramp.com/", className: "h-9" },
  { name: "Informa", src: informaLogo, href: "https://www.informa.com/", className: "h-12" },
  { name: "Geosyntec", src: geosyntecLogo, href: "https://geosyntec.com/", className: "h-14" },
  { name: "Alpha Dog Games", src: alphaDogGamesLogo, href: "https://www.alphadoggames.com/", className: "h-24" },
  { name: "LiveEO", src: liveeoLogo, href: "https://www.live-eo.com/", className: "h-9" },
  { name: "Alpha Foundations", src: alphaFoundationsLogo, href: "https://www.alphafoundations.com/", className: "h-16" },
  // No alpha channel, so brightness-0 would black out the white background
  { name: "Canstar Restorations", src: canstarLogo, href: "https://www.canstarrestorations.com/", className: "h-9 mix-blend-multiply", filter: "grayscale contrast-300" },
  { name: "Andersen & Nielsen", src: andersenNielsenLogo, href: "https://www.an.dk/", className: "h-16" },
]

// Each half of the track must be wider than the viewport for the -50% loop to be seamless
const MIN_ITEMS_PER_HALF = 12
const track = Array.from({ length: Math.ceil(MIN_ITEMS_PER_HALF / logos.length) }, () => logos).flat()
const DURATION_S = track.length * 4

export default async function TestimonialGrid({ className, text = englishLandingText.testimonials }) {
  // Random start per request so no logo always leads; connection() keeps it from freezing at build time
  await connection()
  const delay = -Math.random() * DURATION_S

  return (
    <div id="reviews" className={`bg-white pt-10 mb-8 border border-b-0 border-dashed ${className}`}>
      <p className="text-center text-sm font-normal text-black opacity-40 font-heading">{text.usedBy}</p>
      <div className="overflow-hidden pb-10 pt-8 [mask-image:linear-gradient(to_right,transparent,black_15%,black_85%,transparent)]">
        <div
          className="flex w-max animate-marquee hover:[animation-play-state:paused] motion-reduce:animate-none"
          style={{ animationDuration: `${DURATION_S}s`, animationDelay: `${delay}s` }}
        >
          {[0, 1].map(copy => (
            <ul key={copy} className="flex shrink-0 items-center gap-16 pr-16">
              {track.map((logo, i) => {
                const isRepeat = copy === 1 || i >= logos.length
                return (
                  <li key={i} className="shrink-0" aria-hidden={isRepeat}>
                    <a
                      href={logo.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      tabIndex={isRepeat ? -1 : undefined}
                      className="block"
                    >
                      <Image src={logo.src} alt={isRepeat ? "" : logo.name} loading="eager" className={`${logo.className} ${logo.filter ?? "brightness-0"} w-auto opacity-40`} />
                    </a>
                  </li>
                )
              })}
            </ul>
          ))}
        </div>
      </div>
    </div>
  )
}
