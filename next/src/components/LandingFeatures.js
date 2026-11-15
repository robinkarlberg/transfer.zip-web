"use client"

import { englishLandingText } from "@/lib/landing/en";
import { useLanguage } from "@/context/LanguageContext"
import BrandHeader from "@/app/(site)/(downloadupload)/BrandHeader"

import { AnimatePresence, MotionConfig, motion, useInView, useScroll, useSpring, useTransform } from "framer-motion"
import { ArrowDownToLineIcon, LockIcon, MailIcon, ZapIcon } from "lucide-react"
import { Fragment, useEffect, useRef, useState } from "react"
import { IslandReveal } from "./IslandReveal"
import { cn } from "@/lib/utils"
import Squiggle from "./Squiggle"
import DownloadCard, { DownloadActions } from "./DownloadCard"
import ProfilePic from "./ProfilePic"
import { LANDING_PEOPLE } from "@/lib/landing/people"

export const EASE = [0.22, 1, 0.36, 1]

// Fraunces picks its optical size from font-size, so huge text turns into a hairline display cut.
// Pin it to what our regular 48px headings get
const HEADING_OPSZ = "[font-variation-settings:'opsz'_48]"

// Each word rises out of its own clipped box. The padding/negative margin pair keeps accents
// and descenders from being cut off without changing the line layout
function RevealWords({ text, inView, delay = 0, className }) {
  return text.split(" ").map((word, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      <span className="-my-[0.15em] inline-block overflow-hidden py-[0.15em] align-bottom">
        <motion.span
          className={cn("inline-block", className)}
          initial={{ y: "115%" }}
          animate={{ y: inView ? 0 : "115%" }}
          transition={{ duration: 0.9, ease: EASE, delay: delay + i * 0.07 }}
        >
          {word}
        </motion.span>
      </span>
    </Fragment>
  ))
}

function RevealHighlight({ text, inView, delay = 0 }) {
  return (
    <motion.span initial={{ opacity: 0 }} animate={{ opacity: inView ? 1 : 0 }} transition={{ duration: 0.6, delay }}>
      {/* em width scales with the heading; the default 6px looks hairline at these sizes */}
      <Squiggle className="overflow-visible text-primary-500" strokeWidth="0.15em">
        <RevealWords text={text} inView={inView} delay={delay} />
      </Squiggle>
    </motion.span>
  )
}

function FollowupsHeadline({ text }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: "-80px" })

  return (
    <div ref={ref}>
      <p className={cn("relative inline-block font-heading text-2xl font-bold tracking-tight transition-colors delay-700 duration-700 sm:text-4xl", inView ? "text-gray-300" : "text-gray-500")}>
        &ldquo;{text.followupsQuote}&rdquo;
        <svg
          aria-hidden="true"
          className="absolute -inset-x-2 top-1/2 h-[0.45em] w-[calc(100%+1rem)] -translate-y-1/2 overflow-visible text-primary-500"
          viewBox="0 0 200 12"
          preserveAspectRatio="none"
        >
          <motion.path
            d="M2 7 C 50 3, 120 10, 198 5 C 150 9, 80 4, 6 10"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: inView ? 1 : 0 }}
            transition={{ duration: 0.8, ease: "easeInOut", delay: 0.3 }}
          />
        </svg>
      </p>
      <h2 className={cn("mt-4 max-w-5xl text-balance font-heading text-[clamp(2.5rem,6vw,5.5rem)] font-bold leading-[0.95] tracking-tight text-gray-900 sm:mt-6", HEADING_OPSZ)}>
        <RevealWords text={text.followupsTitle} inView={inView} delay={0.9} />{" "}
        <RevealHighlight text={text.followupsAccent} inView={inView} delay={0.9 + text.followupsTitle.split(" ").length * 0.07} />
      </h2>
    </div>
  )
}

const RECIPIENTS = [LANDING_PEOPLE.alex, LANDING_PEOPLE.emma, LANDING_PEOPLE.john]
const LATECOMER = 1

// Two quick downloads, the reminder stamp, then the last download. ms is how long each frame holds
const STORY = [
  { step: 0, downloaded: [false, false, false], ms: 1000 },
  { step: 0, downloaded: [true, false, false], ms: 700 },
  { step: 0, downloaded: [true, false, true], ms: 1800 },
  { step: 1, downloaded: [true, false, true], ms: 500 },
  { step: 1, downloaded: [true, false, true], stamped: true, ms: 2800 },
  { step: 2, downloaded: [true, true, true], stamped: true, ms: 4500 },
]

function StoryTimeline({ steps, active }) {
  return (
    <ol>
      {steps.map((step, i) => (
        <li key={step.time} className="relative pb-10 pl-10 last:pb-0">
          <span
            aria-hidden="true"
            className={cn(
              "absolute left-0 top-1 size-3 rounded-full border-2 transition-colors duration-500",
              i <= active ? "border-gray-900 bg-gray-900" : "border-gray-300 bg-white"
            )}
          />
          {i < steps.length - 1 && (
            <span aria-hidden="true" className="absolute bottom-0 left-[5px] top-5 w-0.5 bg-gray-200">
              <motion.span
                className="absolute inset-0 origin-top bg-gray-900"
                initial={false}
                animate={{ scaleY: i < active ? 1 : 0 }}
                transition={{ duration: 0.5, ease: EASE }}
              />
            </span>
          )}
          <p className="text-sm font-semibold tabular-nums text-gray-500">{step.time}</p>
          <h3 className={cn("mt-2 font-heading text-3xl font-bold tracking-tight transition-colors duration-500 sm:text-4xl", i === active ? "text-gray-900" : "text-gray-300")}>
            {step.title}
          </h3>
          <p className={cn("mt-2 max-w-sm text-base/7 transition-colors duration-500", i === active ? "text-gray-600" : "text-gray-400")}>
            {step.body}
          </p>
        </li>
      ))}
    </ol>
  )
}

function DownloadChip({ downloaded, text }) {
  return (
    <motion.span
      key={downloaded}
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25, ease: EASE }}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold",
        downloaded ? "bg-primary-600 text-white" : "bg-gray-100 text-gray-500"
      )}
    >
      {downloaded && <ArrowDownToLineIcon className="size-3.5" />}
      {downloaded ? text.downloaded : text.notDownloaded}
    </motion.span>
  )
}

function DeliverySheet({ frame, text }) {
  const downloadedCount = frame.downloaded.filter(Boolean).length
  const allDownloaded = downloadedCount === RECIPIENTS.length
  const summary = text.downloadedSummary
    .replace("{downloaded}", downloadedCount)
    .replace("{total}", RECIPIENTS.length)

  return (
    <div className="relative mx-auto w-full max-w-lg">
      <div aria-hidden="true" className="absolute inset-0 rotate-3 rounded-sm bg-gray-100 shadow-lg" />
      <div className="relative -rotate-1 rounded-sm bg-white px-6 pb-8 pt-12 shadow-2xl sm:px-10">
        <div aria-hidden="true" className="absolute -top-3 left-1/2 h-7 w-32 -translate-x-1/2 rotate-2 bg-primary-100 shadow-sm" />
        <div className="flex items-baseline justify-between gap-4">
          <p className="font-heading text-2xl font-bold tracking-tight text-gray-900">{text.transferName}</p>
          <p className="shrink-0 text-sm text-gray-500">{text.transferMeta}</p>
        </div>
        <p className="mt-1 text-sm text-gray-500">{text.sentAt}</p>

        <ul className="mt-6 divide-y divide-gray-200 border-y border-gray-200">
          {RECIPIENTS.map(({ email, fullName, profilePictureUrl }, i) => (
            <li key={email} className="relative flex items-center justify-between gap-3 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <ProfilePic name={fullName} src={profilePictureUrl} size={32} />
                <span className="truncate text-sm font-medium text-gray-900 sm:text-base">{email}</span>
              </div>
              <DownloadChip downloaded={frame.downloaded[i]} text={text} />
              {i === LATECOMER && (
                <AnimatePresence>
                  {frame.stamped && (
                    <div key="stamp" className="pointer-events-none absolute inset-y-0 left-1/2 z-10 flex -translate-x-1/2 items-center">
                      <motion.div
                        initial={{ scale: 2.4, rotate: -28, opacity: 0 }}
                        animate={{ scale: 1, rotate: -9, opacity: 1 }}
                        exit={{ opacity: 0, transition: { duration: 0.3 } }}
                        transition={{ type: "spring", stiffness: 520, damping: 24, opacity: { duration: 0.1 } }}
                        className="rounded-md border-[3px] border-primary-600 px-3 py-1 text-center font-bold uppercase text-primary-600 outline-2 outline-offset-2 outline-primary-600 mix-blend-multiply"
                      >
                        <span className="block text-base tracking-widest sm:text-lg">{text.stamp}</span>
                        <span className="block border-t-2 border-primary-600 text-[10px] tracking-wider">{text.stampDate}</span>
                      </motion.div>
                    </div>
                  )}
                </AnimatePresence>
              )}
            </li>
          ))}
        </ul>

        <p className="relative mt-6 inline-block font-heading text-xl font-bold tabular-nums text-gray-900">
          {summary}
          <AnimatePresence>
            {allDownloaded && (
              <svg key="circle" aria-hidden="true" className="absolute -inset-x-5 -inset-y-3 h-[calc(100%+1.5rem)] w-[calc(100%+2.5rem)] overflow-visible text-primary-500" viewBox="0 0 200 64" preserveAspectRatio="none">
                <motion.path
                  d="M112 6 C 60 2, 8 12, 6 34 C 4 56, 70 62, 120 58 C 172 54, 198 42, 194 24 C 190 8, 140 2, 92 8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 1 }}
                  animate={{ pathLength: 1, transition: { duration: 0.7, ease: "easeInOut", delay: 0.4 } }}
                  exit={{ opacity: 0, transition: { duration: 0.3 } }}
                />
              </svg>
            )}
          </AnimatePresence>
        </p>
      </div>

      <AnimatePresence>
        {allDownloaded && (
          <div key="toast" className="absolute -top-8 right-0 z-20 max-w-full rotate-2 sm:-right-8">
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.45, ease: EASE, delay: 0.9 } }}
              exit={{ opacity: 0, y: -6, transition: { duration: 0.3 } }}
              className="flex items-center gap-3 rounded-xl bg-gray-900 py-2.5 pl-2.5 pr-4 text-white shadow-xl"
            >
              <ProfilePic name={RECIPIENTS[LATECOMER].fullName} src={RECIPIENTS[LATECOMER].profilePictureUrl} size={32} />
              <span className="truncate text-sm font-semibold">
                {text.downloadedNotification.replace("{email}", RECIPIENTS[LATECOMER].email)}
              </span>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}

function FollowupsStory({ text }) {
  const ref = useRef(null)
  const inView = useInView(ref, { margin: "-100px" })
  const [frameIndex, setFrameIndex] = useState(0)

  // Restarts from Monday every time it scrolls back into view, so the story is always read in order
  useEffect(() => {
    if (!inView) return
    let cancelled = false
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

    async function loop() {
      while (!cancelled) {
        for (let i = 0; i < STORY.length; i++) {
          if (cancelled) return
          setFrameIndex(i)
          await sleep(STORY[i].ms)
        }
      }
    }

    loop()
    return () => {
      cancelled = true
    }
  }, [inView])

  const frame = STORY[frameIndex]

  return (
    <div ref={ref} className="grid items-center gap-20 lg:grid-cols-12 lg:gap-8">
      <div className="lg:col-span-5">
        <StoryTimeline steps={text.steps} active={frame.step} />
      </div>
      <div className="lg:col-span-6 lg:col-start-7">
        <DeliverySheet frame={frame} text={text} />
      </div>
    </div>
  )
}

function Star({ className }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={cn("size-[0.45em] shrink-0 animate-[spin_12s_linear_infinite] motion-reduce:animate-none", className)}>
      <path fill="currentColor" d="M24 12 L16.16 13.72 L20.49 20.49 L13.72 16.16 L12 24 L10.28 16.16 L3.51 20.49 L7.84 13.72 L0 12 L7.84 10.28 L3.51 3.51 L10.28 7.84 L12 0 L13.72 7.84 L20.49 3.51 L16.16 10.28 Z" />
    </svg>
  )
}

// One lap of words is rendered before the anchor word so drifting right never exposes an empty edge.
// The measured offset puts the anchor word at the left edge when the band is mid-screen
function BandRow({ words, anchor, x, className }) {
  const rowRef = useRef(null)
  const anchorRef = useRef(null)
  const [offset, setOffset] = useState(0)
  const row = [...words, ...words, ...words]
  const anchorIndex = words.length + anchor

  // Observing the row catches both viewport resizes and the web font swapping in
  useEffect(() => {
    const observer = new ResizeObserver(() => setOffset(anchorRef.current.offsetLeft))
    observer.observe(rowRef.current)
    return () => observer.disconnect()
  }, [])

  return (
    <motion.div ref={rowRef} style={{ x, marginLeft: -offset }} className={cn("relative flex w-max items-center gap-[0.25em] whitespace-nowrap", className)}>
      {row.map((word, i) => (
        <Fragment key={i}>
          <span ref={i === anchorIndex ? anchorRef : undefined}>{word}</span>
          <Star className="text-primary-500" />
        </Fragment>
      ))}
    </motion.div>
  )
}

// Two rows of giant words drifting in opposite directions, driven by scroll position rather than time.
// The top row carries the first half of the sequence, the bottom row the second. 9vw keeps each half on one screen
function LifecycleBand({ words }) {
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] })
  const progress = useSpring(scrollYProgress, { stiffness: 60, damping: 20, mass: 0.6, restDelta: 0.0001 })
  // vw, not %: the row is several screens wide, so a % of it moved faster than the page scrolled
  const forward = useTransform(progress, [0, 1], ["10vw", "-10vw"])
  const backward = useTransform(progress, [0, 1], ["-10vw", "10vw"])

  return (
    <div ref={ref} aria-hidden="true" className={cn("select-none overflow-hidden py-20 font-heading text-[9vw] font-bold leading-[1.05] tracking-tight sm:py-28", HEADING_OPSZ)}>
      <BandRow words={words} anchor={0} x={forward} className="text-gray-900" />
      <BandRow words={words} anchor={Math.ceil(words.length / 2)} x={backward} className="text-gray-300" />
    </div>
  )
}

export function Chapter({ title, accent, description, Widget, canvasClassName, reverse = false, text, children }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: "-120px" })
  const titleWords = title.split(" ").length

  return (
    <article ref={ref} className="grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-8">
      <div className={cn("min-w-0 lg:col-span-6", reverse && "lg:col-start-7 lg:row-start-1")}>
        <h2 className={cn("font-heading text-[clamp(2rem,10vw,2.5rem)] font-bold tracking-tight text-gray-900 sm:text-6xl xl:text-7xl", HEADING_OPSZ)}>
          <RevealWords text={title} inView={inView} />{" "}
          <RevealHighlight text={accent} inView={inView} delay={titleWords * 0.07} />
        </h2>
        <p className="mt-8 max-w-md text-lg/8 text-gray-600">{description}</p>
        {children}
      </div>
      <div className={cn("relative isolate flex min-h-80 min-w-0 items-center justify-center overflow-hidden rounded-2xl p-6 sm:min-h-96 sm:p-12 lg:col-span-6", reverse && "lg:col-start-1 lg:row-start-1")}>
        <div aria-hidden="true" className={cn("grain absolute inset-0 -z-10 before:inset-0", canvasClassName)} />
        <div className="w-full max-w-sm">
          <Widget text={text} />
        </div>
      </div>
    </article>
  )
}

const BRANDING_FILES = [
  { name: "Campaign film.mp4", type: "video/mp4", size: 1800000000 },
  { name: "Key visual.tif", type: "image/tiff", size: 24000000 },
  { name: "Brand guidelines.pdf", type: "application/pdf", size: 4200000 },
]
const BRANDING_LOGO = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect width="36" height="36" rx="18" fill="#155dfc"/><path d="M13 25v-8a5 5 0 0 1 10 0v8" fill="none" stroke="white" stroke-width="3" stroke-linecap="round"/></svg>`)

function DownloadPreview({ label, children }) {
  const ref = useRef(null)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / 384))
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])

  return (
    <IslandReveal>
      <figure ref={ref} aria-label={label}>
        <div inert aria-hidden="true" className="w-96" style={{ zoom: scale }}>
          {children}
        </div>
      </figure>
    </IslandReveal>
  )
}

function BrandingWidget({ text }) {
  const { t, language } = useLanguage()

  return (
    <DownloadPreview label={text.brandingPreview}>
      <div className="relative px-4 pt-28 [transform:translateZ(0)]">
        <BrandHeader brandProfile={{ name: text.brandingBrand, iconUrl: BRANDING_LOGO }} />
        <DownloadCard
          name={text.brandingProject}
          sender={LANDING_PEOPLE.alex}
          files={BRANDING_FILES}
          size={BRANDING_FILES.reduce((total, file) => total + file.size, 0)}
          expiry={text.brandingExpiry}
          language={language}
          t={t}
          headingAs="h3"
        >
          <DownloadActions t={t} />
        </DownloadCard>
      </div>
    </DownloadPreview>
  )
}

function TypingDots({ color = "bg-gray-400" }) {
  return (
    <div className="flex items-center gap-1 py-1">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className={cn("size-1.5 rounded-full", color)}
          animate={{ y: [0, -3, 0] }}
          transition={{
            duration: 0.8,
            ease: "easeInOut",
            repeat: Infinity,
            delay: i * 0.15,
          }}
        />
      ))}
    </div>
  )
}

function TransferRequestsWidget({ text }) {
  const [step, setStep] = useState(0)
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: "-50px" })

  useEffect(() => {
    if (!inView) return
    let cancelled = false
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

    async function run() {
      await sleep(500)
      if (cancelled) return
      setStep(1)
      await sleep(500)
      if (cancelled) return
      setStep(2)
      await sleep(800)
      if (cancelled) return
      setStep(3)
      await sleep(1400)
      if (cancelled) return
      setStep(4)
      await sleep(1800)
      if (cancelled) return
      setStep(5)
    }

    run()
    return () => {
      cancelled = true
    }
  }, [inView])

  return (
    <div ref={ref}>
      <IslandReveal>
        <div className="min-h-72 space-y-2 rounded-xl bg-white p-3">
          <AnimatePresence mode="wait" initial={false}>
            {step === 1 && (
              <motion.div
                key="left-typing"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="flex justify-start"
              >
                <div className="bg-gray-100 rounded-2xl rounded-bl-sm px-3 py-2.5">
                  <TypingDots />
                </div>
              </motion.div>
            )}
            {step >= 2 && (
              <motion.div
                key="left-message"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="flex justify-start"
              >
                <div className="min-w-0 bg-gray-100 text-gray-900 text-sm rounded-2xl rounded-bl-sm px-3 py-2 max-w-[85%]">
                  <p>{text.hello}</p>
                  <p className="mt-3">{text.question}</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence mode="wait" initial={false}>
            {step === 3 && (
              <motion.div
                key="right-typing"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="flex items-end justify-end gap-2"
              >
                <div className="bg-primary-500 rounded-2xl rounded-br-sm px-3 py-2.5">
                  <TypingDots color="bg-white" />
                </div>
                <ProfilePic name={LANDING_PEOPLE.john.fullName} src={LANDING_PEOPLE.john.profilePictureUrl} size={28} />
              </motion.div>
            )}
            {step >= 4 && (
              <motion.div
                key="right-message"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="flex items-end justify-end gap-2"
              >
                <div className="min-w-0 bg-primary-500 text-white text-sm rounded-2xl rounded-br-sm px-3 py-2 max-w-[85%]">
                  <p>{text.reply} <span className="break-words font-mono underline">transfer.zip/upload/7ab516…</span></p>
                  <p className="mt-3">{text.noAccount}</p>
                </div>
                <ProfilePic name={LANDING_PEOPLE.john.fullName} src={LANDING_PEOPLE.john.profilePictureUrl} size={28} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="mt-3 min-h-20">
          <AnimatePresence>
            {step >= 5 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="flex items-center gap-3 rounded-xl bg-white p-4 shadow-sm"
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-primary-600">
                  <MailIcon className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900">{text.requestsReceived}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{text.requestsReceivedMeta}</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </IslandReveal>
    </div>
  )
}

const DELIVERY_FOLDERS = [
  { count: 3, fileSize: 600000000, extension: "mp4" },
  { count: 8, fileSize: 287500000, extension: "tif" },
  { count: 1, fileSize: 100000000, extension: "zip" },
]

function ProjectDeliveryWidget({ text }) {
  const { t, language } = useLanguage()
  const files = text.deliveryFiles.flatMap((folder, index) => {
    const { count, fileSize, extension } = DELIVERY_FOLDERS[index]
    return Array.from({ length: count }, (_, fileIndex) => ({
      name: `${fileIndex + 1}.${extension}`,
      relativePath: `${folder.name}/${fileIndex + 1}.${extension}`,
      size: fileSize,
    }))
  })

  return (
    <DownloadPreview label={text.brandingPreview}>
      <DownloadCard
        name={text.deliveryProject}
        sender={LANDING_PEOPLE.john}
        files={files}
        size={files.reduce((total, file) => total + file.size, 0)}
        expiry={text.brandingExpiry}
        language={language}
        t={t}
        headingAs="h3"
      >
        <DownloadActions t={t} />
      </DownloadCard>
    </DownloadPreview>
  )
}

const SPEED_TARGET = 1000

function SpeedWidget({ text }) {
  const ref = useRef(null)
  const inView = useInView(ref, { margin: "-50px" })
  const [speed, setSpeed] = useState(0)

  useEffect(() => {
    if (!inView) return
    let cancelled = false
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

    async function loop() {
      while (!cancelled) {
        setSpeed(0)
        await sleep(700)
        for (let i = 0; i <= SPEED_TARGET && !cancelled; i += 15) {
          setSpeed(Math.min(SPEED_TARGET, i + Math.floor(Math.random() * 10)))
          await sleep(40)
        }
        if (cancelled) return
        setSpeed(SPEED_TARGET)
        await sleep(3000)
      }
    }

    loop()
    return () => {
      cancelled = true
    }
  }, [inView])

  return (
    <div ref={ref} aria-hidden="true" className="flex h-32 flex-col justify-between rounded-xl bg-white p-4">
      <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-gray-400">
        <ZapIcon className="size-3.5 text-primary-600" />
        {text.speedLabel}
      </p>
      <div>
        <p className="flex items-baseline gap-1.5">
          <span className="text-3xl font-bold tabular-nums text-gray-900">{speed}</span>
          <span className="text-sm font-medium text-gray-500">Mbit/s</span>
        </p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100">
          <div className="h-full rounded-full bg-primary-500 transition-[width] duration-150 ease-out" style={{ width: `${(speed / SPEED_TARGET) * 100}%` }} />
        </div>
      </div>
    </div>
  )
}

const HEX = "0123456789abcdef"

function EncryptionWidget({ text }) {
  const ref = useRef(null)
  const inView = useInView(ref, { margin: "-50px" })
  const [message, setMessage] = useState(text.sampleMessage)
  const [encrypted, setEncrypted] = useState(false)

  useEffect(() => {
    if (!inView) return
    let cancelled = false
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    const randomHex = () => HEX[Math.floor(Math.random() * HEX.length)]

    async function loop() {
      while (!cancelled) {
        setMessage(text.sampleMessage)
        setEncrypted(false)
        await sleep(2500)
        if (cancelled) return

        const chars = text.sampleMessage.split("")
        setEncrypted(true)
        for (let i = 0; i < chars.length && !cancelled; i++) {
          chars[i] = randomHex()
          setMessage(chars.join(""))
          await sleep(18)
        }
        for (let cycle = 0; cycle < 35 && !cancelled; cycle++) {
          for (let j = 0; j < 5; j++) chars[Math.floor(Math.random() * chars.length)] = randomHex()
          setMessage(chars.join(""))
          await sleep(85)
        }
        await sleep(500)
      }
    }

    loop()
    return () => {
      cancelled = true
    }
  }, [inView, text.sampleMessage])

  return (
    <div ref={ref} aria-hidden="true" className="h-32 rounded-xl bg-white p-4">
      <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-gray-400">
        <LockIcon className={cn("size-3.5 transition-colors duration-300", encrypted ? "text-primary-600" : "text-gray-400")} />
        {text.encryptionLabel}
      </p>
      <p className={cn("mt-3 text-sm transition-colors duration-300", encrypted ? "break-all font-mono text-primary-600" : "text-gray-900")}>
        {message}
      </p>
    </div>
  )
}

function SupportingFeatures({ text }) {
  const features = [
    { Widget: SpeedWidget, title: `${text.speedTitle} ${text.speedAccent}`, description: text.speedDescription },
    { Widget: EncryptionWidget, title: `${text.securityTitle} ${text.securityAccent}`, description: text.securityDescription },
  ]

  return (
    <div className="grid gap-6 md:grid-cols-2">
      {features.map(({ Widget, title, description }) => (
        <div key={title} className="rounded-xl bg-gray-50 p-6 sm:p-8">
          <Widget text={text} />
          <h3 className="mt-6 font-heading text-3xl font-bold tracking-tight text-gray-900 sm:mt-8">{title}</h3>
          <p className="mt-3 text-base/7 text-gray-600">{description}</p>
        </div>
      ))}
    </div>
  )
}

export default function LandingFeatures({ text = englishLandingText.bento }) {
  return (
    <MotionConfig reducedMotion="user">
      <section className="overflow-x-clip bg-white py-24 sm:py-32" id="features">
        <div className="mx-auto max-w-7xl space-y-24 px-6 sm:space-y-32 lg:px-8">
          <Chapter
            title={text.brandingTitle}
            accent={text.brandingAccent}
            description={text.brandingDescription}
            Widget={BrandingWidget}
            canvasClassName="bg-linear-to-br from-primary-600 to-primary-400"
            text={text}
          />
          <Chapter
            title={text.requestsTitle}
            accent={text.requestsAccent}
            description={text.requestsDescription}
            Widget={TransferRequestsWidget}
            canvasClassName="bg-gray-100"
            reverse
            text={text}
          />
          <div>
            <FollowupsHeadline text={text} />
            <div className="mt-20 sm:mt-28">
              <FollowupsStory text={text} />
            </div>
          </div>
        </div>

        <LifecycleBand words={text.lifecycle} />

        <div className="mx-auto max-w-7xl space-y-24 px-6 sm:space-y-32 lg:px-8">
          <Chapter
            title={text.deliveryTitle}
            accent={text.deliveryAccent}
            description={text.deliveryDescription}
            Widget={ProjectDeliveryWidget}
            canvasClassName="bg-gray-100"
            text={text}
          />
          <SupportingFeatures text={text} />
        </div>
      </section>
    </MotionConfig>
  )
}
