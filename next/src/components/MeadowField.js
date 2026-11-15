"use client"

import { useEffect, useRef } from "react"

// Back to front. Farther hills are lighter, like there's more air in between. Turbines stand on the second,
// the last one is the dark ground the foreground grass grows out of
const HILLS = [
  { base: 0.6, rise: 0.07, color: "#123d2a" },
  { base: 0.69, rise: 0.05, color: "#0b2c1e" },
  { base: 0.81, rise: 0.035, color: "#061d13" },
  { base: 0.97, rise: 0.035, color: "#020c07" },
]
const GRASS = [2, 12, 7]
const GUST_SHEEN = [18, 64, 40]
const SHEEN_STEPS = 6
const HEAT_CELL = 8

const random = (min, max) => min + Math.random() * (max - min)
const randomInt = (min, max) => Math.floor(random(min, max + 1))
const mix = (from, to, amount) => `rgb(${from.map((c, i) => Math.round(c + (to[i] - c) * amount)).join(",")})`

const createGlow = (inner, outer) => {
  const glow = document.createElement("canvas")
  glow.width = glow.height = 64
  const ctx = glow.getContext("2d")
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, inner)
  gradient.addColorStop(0.15, outer)
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  return glow
}

// Smooth 0..1 ridge line from a few sine waves of different lengths
const createRidge = () => {
  const waves = [[1100, 0.55], [420, 0.3], [180, 0.15]].map(([length, weight]) => ({
    freq: Math.PI * 2 / random(length * 0.7, length * 1.3),
    phase: random(0, Math.PI * 2),
    weight,
  }))
  return x => waves.reduce((sum, wave) => sum + wave.weight * (0.5 + 0.5 * Math.sin(x * wave.freq + wave.phase)), 0)
}

// Blades in a tuft fan out from one root, and the middle ones grow tallest
const createTuft = (x, ground, height, width, count, spread) => Array.from({ length: count }, (_, k) => {
  const offset = count > 1 ? k / (count - 1) - 0.5 : 0
  return {
    x: x + offset * width * 1.5 + random(-1, 1),
    ground,
    height: height * random(0.55, 1) * (1 - Math.abs(offset) * 0.6),
    width: width * random(0.75, 1.15),
    rest: offset * spread + random(-0.1, 0.1),
    flex: random(0.8, 1.25),
    phase: random(0, Math.PI * 2),
  }
})

export default function MeadowField({ active }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    if (!active) return

    const canvas = canvasRef.current
    const ctx = canvas.getContext("2d")
    const fireflyGlow = createGlow("rgba(254, 249, 195, 1)", "rgba(190, 242, 100, 0.45)")
    const warningGlow = createGlow("rgba(254, 202, 202, 1)", "rgba(239, 68, 68, 0.6)")
    const spine = new Float32Array(64)
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches

    let w = 0, h = 0, sky, sheens, ridges, edge, field, stalks, turbines, stars, fireflies, gusts, heat

    const hillY = (index, x) => h * (HILLS[index].base - HILLS[index].rise * ridges[index](x))

    const spawnGust = anywhere => ({
      x: anywhere ? random(0, w) : -random(200, 1400),
      speed: random(0.22, 0.38),
      strength: random(0.5, 1),
      width: random(200, 400),
    })

    const scatter = () => {
      ridges = HILLS.map(createRidge)
      // Short grass on the crest of the nearest hill, so its outline reads as grass and not a smooth curve
      edge = Array.from({ length: Math.ceil(w / 5) }, (_, i) => createTuft((i + Math.random()) * 5, null, random(0.008, 0.022), random(1.4, 2.2), randomInt(2, 4), 0.9)).flat()
      // Ground is how far below the dark ground's crest a tuft is rooted. Lower means closer, so taller
      field = Array.from({ length: Math.ceil(w / 4) }, (_, i) => {
        const ground = random(0, 0.06) ** 1.3
        const tall = Math.random() < 0.1 ? 1.4 : 1
        return createTuft((i + Math.random()) * 4, ground, (random(0.03, 0.08) + ground * 2.4) * tall, random(1.8, 3.2), randomInt(3, 7), random(0.7, 1.3))
      }).flat().sort((a, b) => a.ground - b.ground)
      stalks = Array.from({ length: Math.max(3, Math.round(w / 200)) }, () => ({
        x: random(0, w),
        ground: random(0.01, 0.04),
        height: random(0.12, 0.2),
        width: 1.4,
        rest: random(-0.05, 0.18),
        flex: 1.1,
        phase: random(0, Math.PI * 2),
      }))
      const turbineCount = Math.max(2, Math.round(w / 420))
      turbines = Array.from({ length: turbineCount }, (_, i) => ({
        x: (i + random(0.25, 0.75)) * w / turbineCount,
        size: random(0.075, 0.11),
        speed: random(0.00035, 0.0006),
        phase: random(0, Math.PI * 2),
      }))
      stars = Array.from({ length: Math.round(w / 10) }, () => {
        const y = random(0, 1) ** 1.4 * 0.55
        return { x: random(0, w), y, size: random(0.6, 1.6), alpha: random(0.25, 0.85) * (1 - y / 0.55), speed: random(0.0005, 0.002), phase: random(0, Math.PI * 2) }
      })
      fireflies = Array.from({ length: Math.max(8, Math.round(w / 60)) }, () => ({
        x: random(0, w),
        y: random(0.74, 0.98),
        drift: random(20, 60),
        speed: random(0.0002, 0.0005),
        blink: random(0.0008, 0.002),
        phase: random(0, Math.PI * 2),
      }))
      gusts = Array.from({ length: Math.max(2, Math.round(w / 600)) }, () => spawnGust(true))
      heat = new Float32Array(Math.ceil(w / HEAT_CELL) + 1)
    }

    const resize = () => {
      const { innerWidth, innerHeight, devicePixelRatio: dpr } = window
      canvas.width = innerWidth * dpr
      canvas.height = innerHeight * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // Mobile toolbars change the height while scrolling, so only reseed the meadow when the width changes
      const reseed = innerWidth !== w
      w = innerWidth
      h = innerHeight
      if (reseed) scatter()
      sky = ctx.createLinearGradient(0, 0, 0, h * HILLS[0].base)
      sky.addColorStop(0, "#030712")
      sky.addColorStop(0.45, "#04100b")
      sky.addColorStop(0.75, "#0a2a1d")
      sky.addColorStop(1, "#1a5038")
      // Gusts only catch the light near the tips, the roots stay the color of the ground
      sheens = Array.from({ length: SHEEN_STEPS + 1 }, (_, step) => {
        const sheen = ctx.createLinearGradient(0, h * 0.7, 0, h * 0.95)
        sheen.addColorStop(0, mix(GRASS, GUST_SHEEN, step / SHEEN_STEPS))
        sheen.addColorStop(1, HILLS[3].color)
        return sheen
      })
    }

    const heatAt = x => heat[Math.max(0, Math.min(heat.length - 1, Math.round(x / HEAT_CELL)))]
    const windAt = (x, now) => 0.05 + Math.sin(now * 0.0008 + x * 0.003) * 0.07 + Math.sin(now * 0.0019 + x * 0.009) * 0.03 + heatAt(x) * 0.6

    // Lean grows toward the tip (rest * t + bend * t^2), so blades curve instead of tilting like sticks
    const traceBlade = (x, y, height, width, rest, bend, segments, taper) => {
      let px = x, py = y, theta = 0
      for (let i = 0; i <= segments; i++) {
        const t = i / segments
        theta = rest * t + bend * t * t
        if (i > 0) {
          px += Math.sin(theta) * height / segments
          py -= Math.cos(theta) * height / segments
        }
        spine[i * 4] = px
        spine[i * 4 + 1] = py
        spine[i * 4 + 2] = theta
        spine[i * 4 + 3] = width / 2 * (1 - t * taper)
      }
      ctx.moveTo(spine[0] - Math.cos(spine[2]) * spine[3], spine[1] - Math.sin(spine[2]) * spine[3])
      for (let i = 4; i <= segments * 4; i += 4) {
        ctx.lineTo(spine[i] - Math.cos(spine[i + 2]) * spine[i + 3], spine[i + 1] - Math.sin(spine[i + 2]) * spine[i + 3])
      }
      for (let i = segments * 4; i >= 0; i -= 4) {
        ctx.lineTo(spine[i] + Math.cos(spine[i + 2]) * spine[i + 3], spine[i + 1] + Math.sin(spine[i + 2]) * spine[i + 3])
      }
      ctx.closePath()
      return [px, py, theta]
    }

    const bendOf = (blade, now, scale) => windAt(blade.x, now) * blade.flex * scale + Math.sin(now * 0.004 + blade.phase) * 0.02

    const drawHill = index => {
      ctx.beginPath()
      ctx.moveTo(0, h)
      for (let x = 0; x <= w + 8; x += 8) ctx.lineTo(x, hillY(index, x))
      ctx.lineTo(w, h)
      ctx.closePath()
      ctx.fillStyle = HILLS[index].color
      ctx.fill()
    }

    const drawTurbines = now => {
      ctx.fillStyle = HILLS[1].color
      for (const turbine of turbines) {
        const size = turbine.size * h
        const baseY = hillY(1, turbine.x) + 2
        const hubY = baseY - size
        ctx.beginPath()
        ctx.moveTo(turbine.x - size * 0.022, baseY)
        ctx.lineTo(turbine.x - size * 0.009, hubY)
        ctx.lineTo(turbine.x + size * 0.009, hubY)
        ctx.lineTo(turbine.x + size * 0.022, baseY)
        ctx.closePath()
        ctx.fill()
        ctx.beginPath()
        for (let k = 0; k < 3; k++) {
          const angle = now * turbine.speed + turbine.phase + k * Math.PI * 2 / 3
          const dx = Math.sin(angle), dy = -Math.cos(angle)
          const length = size * 0.5
          const chord = size * 0.022
          ctx.moveTo(turbine.x - dy * chord * 0.4, hubY + dx * chord * 0.4)
          ctx.lineTo(turbine.x + dx * length * 0.22 - dy * chord, hubY + dy * length * 0.22 + dx * chord)
          ctx.lineTo(turbine.x + dx * length, hubY + dy * length)
          ctx.lineTo(turbine.x + dx * length * 0.2 + dy * chord * 0.5, hubY + dy * length * 0.2 - dx * chord * 0.5)
          ctx.closePath()
        }
        ctx.fill()
        ctx.beginPath()
        ctx.arc(turbine.x, hubY, size * 0.024, 0, Math.PI * 2)
        ctx.fill()
      }
      // Real turbines flash their warning lights in sync
      ctx.globalAlpha = Math.max(0, Math.sin(now * 0.0025)) ** 4
      for (const turbine of turbines) {
        ctx.drawImage(warningGlow, turbine.x - 6, hillY(1, turbine.x) + 2 - turbine.size * h - 6, 12, 12)
      }
      ctx.globalAlpha = 1
    }

    const drawFireflies = (now, from, to) => {
      for (const fly of fireflies.slice(from, to)) {
        const x = fly.x + Math.sin(now * fly.speed + fly.phase) * fly.drift
        const y = h * fly.y + Math.sin(now * fly.speed * 1.7 + fly.phase * 2) * fly.drift * 0.5
        ctx.globalAlpha = Math.max(0, Math.sin(now * fly.blink + fly.phase)) ** 2
        ctx.drawImage(fireflyGlow, x - 14, y - 14, 28, 28)
      }
      ctx.globalAlpha = 1
    }

    const draw = now => {
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = "#ffffff"
      for (const star of stars) {
        ctx.globalAlpha = star.alpha * (0.7 + 0.3 * Math.sin(now * star.speed + star.phase))
        ctx.fillRect(star.x, star.y * h, star.size, star.size)
      }
      ctx.globalAlpha = 1

      // Gusts trail a long tail behind a short leading edge, so the grass springs back slowly
      heat.fill(0)
      for (const gust of gusts) {
        for (let i = 0; i < heat.length; i++) {
          const d = i * HEAT_CELL - gust.x
          const spread = d > 0 ? gust.width * 0.35 : gust.width
          heat[i] = Math.max(heat[i], gust.strength * Math.exp(-((d / spread) ** 2)))
        }
      }

      drawHill(0)
      drawHill(1)
      drawTurbines(now)
      drawHill(2)

      ctx.beginPath()
      for (const blade of edge) {
        traceBlade(blade.x, hillY(2, blade.x) + 2, blade.height * h, blade.width, blade.rest, bendOf(blade, now, 0.7), 3, 1)
      }
      ctx.fillStyle = HILLS[2].color
      ctx.fill()

      drawFireflies(now, 0, fireflies.length / 2)
      drawHill(3)

      for (let step = 0; step <= SHEEN_STEPS; step++) {
        ctx.beginPath()
        for (const blade of field) {
          if (Math.round(heatAt(blade.x) * SHEEN_STEPS) !== step) continue
          traceBlade(blade.x, hillY(3, blade.x) + blade.ground * h + 2, blade.height * h, blade.width, blade.rest, bendOf(blade, now, 1), 6, 1)
        }
        ctx.fillStyle = sheens[step]
        ctx.fill()
      }

      ctx.beginPath()
      for (const stalk of stalks) {
        const [tipX, tipY, theta] = traceBlade(stalk.x, hillY(3, stalk.x) + stalk.ground * h, stalk.height * h, stalk.width, stalk.rest, bendOf(stalk, now, 1), 8, 0.4)
        // Seed head: a slim spindle continuing along the stem's direction
        const length = h * 0.02
        const dx = Math.sin(theta), dy = -Math.cos(theta)
        ctx.moveTo(tipX, tipY)
        ctx.quadraticCurveTo(tipX + dx * length * 0.5 - dy * 2.2, tipY + dy * length * 0.5 + dx * 2.2, tipX + dx * length, tipY + dy * length)
        ctx.quadraticCurveTo(tipX + dx * length * 0.5 + dy * 2.2, tipY + dy * length * 0.5 - dx * 2.2, tipX, tipY)
      }
      ctx.fillStyle = HILLS[3].color
      ctx.fill()

      drawFireflies(now, fireflies.length / 2, fireflies.length)
    }

    let frame
    let last
    const loop = now => {
      // Clamped so a backgrounded tab doesn't teleport the gusts when it comes back
      const dt = last === undefined ? 0 : Math.min(now - last, 50)
      last = now
      gusts = gusts.map(gust => {
        gust.x += gust.speed * dt
        return gust.x - gust.width > w ? spawnGust(false) : gust
      })
      draw(now)
      frame = requestAnimationFrame(loop)
    }

    const onResize = () => {
      resize()
      draw(last ?? 0)
    }

    onResize()
    if (!reduceMotion) frame = requestAnimationFrame(loop)
    window.addEventListener("resize", onResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("resize", onResize)
    }
  }, [active])

  return <canvas ref={canvasRef} className="absolute inset-0 size-full" />
}
