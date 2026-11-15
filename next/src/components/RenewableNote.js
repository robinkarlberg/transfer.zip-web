"use client"

import { englishLandingText } from "@/lib/landing/en";

import { CheckIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import MeadowField from "@/components/MeadowField"
import { cn } from "@/lib/utils"

const SOURCES = [
  { label: "hetzner.com", href: "https://www.hetzner.com/unternehmen/nachhaltigkeit/" },
  { label: "cloudflare.com", href: "https://blog.cloudflare.com/cloudflare-committed-to-building-a-greener-internet/" },
]

function Cite({ sources, label }) {
  return (
    <sup className="ml-0.5 font-semibold text-green-700">
      {sources.map((index, i) => (
        <span key={index}>
          {i > 0 && ","}
          <a href={SOURCES[index].href} target="_blank" rel="noopener noreferrer" aria-label={`${label} ${index + 1}`} className="hover:underline">{index + 1}</a>
        </span>
      ))}
    </sup>
  )
}

function Fact({ children }) {
  return (
    <li className="flex items-center gap-3 text-gray-900">
      <CheckIcon size={18} strokeWidth={3} className="shrink-0 text-green-600" />
      <span>{children}</span>
    </li>
  )
}

export default function RenewableNote({ text = englishLandingText.energy }) {
  const sectionRef = useRef(null)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const section = sectionRef.current
    // Separate enter/exit lines so the page lights back up while the next section is still peeking in
    const update = () => {
      const { top, bottom } = section.getBoundingClientRect()
      setInView(top < window.innerHeight * 0.2 && bottom > window.innerHeight * 0.8)
    }
    update()
    window.addEventListener("scroll", update, { passive: true })
    window.addEventListener("resize", update)
    return () => {
      window.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
    }
  }, [])

  return (
    <>
      {/* Same z as the section but earlier in the DOM: covers the page, not the section. Header is z-30 so nav stays usable */}
      <div aria-hidden="true" className={cn("pointer-events-none fixed inset-0 z-20 bg-gray-950 transition-opacity duration-700", inView ? "opacity-100" : "opacity-0")}>
        <MeadowField active={inView} />
      </div>
      <section ref={sectionRef} id="renewable-energy" className="relative z-20 px-2 sm:px-4">
        <div className="py-42 sm:py-64">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8">
            {/* Starts on the white page and only goes dark mid-scroll, so the text has to flip with the backdrop */}
            <h2 className={cn("px-2 font-heading text-balance text-4xl font-bold tracking-tight transition-colors duration-700 sm:px-0 sm:text-5xl", inView ? "text-white" : "text-gray-900")}>
              {text.title}
            </h2>
            <div className="relative lg:rotate-1">
              <div aria-hidden="true" className="absolute inset-0 -rotate-3 rounded-sm bg-gray-100 shadow-lg" />
              <div className="relative rounded-sm bg-white px-6 pt-12 pb-10 shadow-2xl sm:px-10">
                <div aria-hidden="true" className="absolute -top-3 left-1/2 h-7 w-32 -translate-x-1/2 -rotate-3 bg-green-100 shadow-sm" />
                {/* Rules sit on the text baseline, so every block below must keep the 2rem line rhythm */}
                <div className="-mx-6 bg-[linear-gradient(to_bottom,transparent_calc(2rem-1px),var(--color-gray-200)_calc(2rem-1px))] bg-size-[100%_2rem] bg-position-[0_-5px] px-6 text-lg/8 text-gray-700 sm:-mx-10 sm:px-10">
                  <p>
                    {text.introBefore} <span className="underline decoration-wavy decoration-green-500">{text.introHighlight}</span>{text.introAfter}
                    <Cite sources={[0, 1]} label={text.source} />
                  </p>
                  <ul className="mt-8">
                    {text.facts.map(fact => (
                      <Fact key={fact}>{fact}<Cite sources={[0]} label={text.source} /></Fact>
                    ))}
                    <Fact>{text.noAi}</Fact>
                  </ul>
                  <ol className="mt-8 flex flex-wrap gap-x-6 text-sm/8 text-gray-500">
                    {SOURCES.map((source, index) => (
                      <li key={source.href}>
                        <sup className="mr-1 font-semibold text-green-700">{index + 1}</sup>
                        <a href={source.href} target="_blank" rel="noopener noreferrer" className="hover:underline">{source.label}</a>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
