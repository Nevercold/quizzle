<script setup lang="ts">
// Confetti rain for the podium: a few seconds on a canvas, no dependency. Skipped with reduced motion.
const DURATION_MS = 7000
const COLORS = ['#7c3aed', '#dc2626', '#2563eb', '#d97706', '#16a34a', '#db2777']

const canvas = useTemplateRef('canvas')
let frame = 0

onMounted(() => {
  const el = canvas.value
  const ctx = el?.getContext('2d')
  if (!el || !ctx || matchMedia('(prefers-reduced-motion: reduce)').matches) return

  el.width = innerWidth * devicePixelRatio
  el.height = innerHeight * devicePixelRatio
  const w = () => el.width
  const h = () => el.height
  const s = devicePixelRatio

  // Rain from above (staggered start heights), swaying sideways while falling
  const pieces = Array.from({ length: 200 }, () => ({
    x: Math.random() * w(),
    y: -Math.random() * h() * 0.6,
    vy: (2.5 + Math.random() * 3) * s,
    sway: Math.random() * Math.PI * 2,
    size: (7 + Math.random() * 7) * s,
    rot: Math.random() * Math.PI,
    vrot: (Math.random() - 0.5) * 0.2,
    color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
  }))

  const start = performance.now()
  const step = (now: number) => {
    const t = now - start
    ctx.clearRect(0, 0, w(), h())
    ctx.globalAlpha = t > DURATION_MS - 1000 ? Math.max(0, (DURATION_MS - t) / 1000) : 1
    for (const p of pieces) {
      p.sway += 0.05
      p.x += Math.sin(p.sway) * 1.5 * s
      p.y += p.vy
      p.rot += p.vrot
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.fillStyle = p.color
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    if (t < DURATION_MS) frame = requestAnimationFrame(step)
    else ctx.clearRect(0, 0, w(), h())
  }
  frame = requestAnimationFrame(step)
})

onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <canvas
    ref="canvas"
    class="pointer-events-none fixed inset-0 size-full z-40"
    aria-hidden="true"
  />
</template>
