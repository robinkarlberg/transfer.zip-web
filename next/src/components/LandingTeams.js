"use client"

import { englishLandingText } from "@/lib/landing/en"
import { AnimatePresence, MotionConfig, motion, useInView } from "framer-motion"
import { MailIcon, SendIcon, ShieldIcon, UserCheckIcon } from "lucide-react"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { IslandReveal } from "./IslandReveal"
import { Chapter, EASE } from "./LandingFeatures"
import ProfilePic from "./ProfilePic"
import { LANDING_PEOPLE } from "@/lib/landing/people"
import { cn } from "@/lib/utils"

// Newest first. The first event arrives while the widget is on screen
const TEAM_EVENTS = [
  { key: "joined", icon: UserCheckIcon, person: LANDING_PEOPLE.john },
  { key: "invited", icon: MailIcon, person: LANDING_PEOPLE.maria },
  { key: "created", icon: SendIcon, person: LANDING_PEOPLE.alex },
  { key: "roleChanged", icon: ShieldIcon, person: LANDING_PEOPLE.emma },
]

function ActivityRow({ event: { key, icon: Icon, person }, text, last }) {
  return (
    <div className={cn("flex items-start gap-2.5", last ? "pt-2.5" : "py-2.5")}>
      <ProfilePic name={text[key].actor} src={person.profilePictureUrl} size={28} />
      <div className="min-w-0">
        <p className="text-sm text-gray-800">
          <span className="font-semibold text-gray-900">{text[key].actor}</span> {text[key].action}
        </p>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500"><Icon size={12} />{text[key].time}</p>
      </div>
    </div>
  )
}

function TeamWidget({ text }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: "-50px" })
  const [joined, setJoined] = useState(false)

  useEffect(() => {
    if (!inView) return
    const timeout = setTimeout(() => setJoined(true), 2200)
    return () => clearTimeout(timeout)
  }, [inView])

  const stats = [
    { label: text.members, value: joined ? "6/8" : "5/8" },
    { label: text.transfersThisMonth, value: "42" },
    { label: text.totalDownloads, value: "318" },
  ]
  const events = joined ? TEAM_EVENTS : TEAM_EVENTS.slice(1)

  return (
    <div ref={ref} aria-hidden="true" className="space-y-3">
      <IslandReveal>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {stats.map((stat) => (
            <div key={stat.label} className="flex flex-row-reverse items-baseline justify-between gap-3 rounded-xl bg-white p-3.5 sm:flex-col sm:items-stretch sm:justify-start sm:gap-1">
              <motion.p
                key={stat.value}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EASE }}
                className="text-2xl font-bold tabular-nums text-gray-900"
              >
                {stat.value}
              </motion.p>
              <p className="text-sm text-gray-500 sm:text-xs">{stat.label}</p>
            </div>
          ))}
        </div>
      </IslandReveal>

      <IslandReveal delay={300}>
        <div className="rounded-xl bg-white p-3.5">
          <p className="text-sm font-semibold text-gray-900">{text.recentActivity}</p>
          {/* An invisible copy of the full feed reserves its final height, so the arriving event
              doesn't grow the canvas and shift the whole page */}
          <div className="mt-2 grid">
            <ul className="invisible col-start-1 row-start-1 divide-y divide-gray-100">
              {TEAM_EVENTS.map((event, i) => (
                <li key={event.key}>
                  <ActivityRow event={event} text={text} last={i === TEAM_EVENTS.length - 1} />
                </li>
              ))}
            </ul>
            <ul className="col-start-1 row-start-1 divide-y divide-gray-100">
              <AnimatePresence initial={false}>
                {events.map((event, i) => (
                  <motion.li
                    key={event.key}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    transition={{ duration: 0.5, ease: EASE }}
                    className="overflow-hidden"
                  >
                    <ActivityRow event={event} text={text} last={i === events.length - 1} />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </div>
        </div>
      </IslandReveal>
    </div>
  )
}

export default function LandingTeams({ text = englishLandingText.teams, pricingHref = "/pricing" }) {
  const features = [
    { name: text.membersTitle, description: text.membersDescription },
    { name: text.oversightTitle, description: text.oversightDescription },
    { name: text.activityTitle, description: text.activityDescription },
    { name: text.sharedTitle, description: text.sharedDescription },
  ]

  return (
    <MotionConfig reducedMotion="user">
      <section className="bg-white py-24 sm:py-32" id="teams">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <Chapter
            title={text.title}
            accent={text.accent}
            description={text.description}
            Widget={TeamWidget}
            canvasClassName="bg-linear-to-br from-primary-600 to-primary-400"
            reverse
            text={text}
          >
            <Link
              href={pricingHref}
              className="mt-10 inline-flex rounded-full bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-primary-500"
            >
              {text.button} &rarr;
            </Link>
          </Chapter>

          <dl className="mt-20 grid gap-x-8 gap-y-12 sm:mt-28 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((feature) => (
              <div key={feature.name} className="border-t border-gray-200 pt-6">
                <dt className="font-heading text-2xl font-bold tracking-tight text-gray-900">{feature.name}</dt>
                <dd className="mt-3 text-base/7 text-gray-600">{feature.description}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </MotionConfig>
  )
}
