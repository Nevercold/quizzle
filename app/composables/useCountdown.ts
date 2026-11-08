import type { Timer } from '#shared/utils/game'

/**
 * Remaining time of a question, computed locally from the server deadline.
 * The clock offset between server and device is taken from `serverNow` on every update.
 */
export function useCountdown(timer: () => Timer | undefined, totalSec: () => number | undefined) {
  const remainingMs = ref(0)
  let offset = 0
  let frame: ReturnType<typeof setInterval> | undefined

  function update() {
    const t = timer()
    if (!t) return (remainingMs.value = 0)
    if (t.deadline === null) return (remainingMs.value = t.remainingMs ?? 0)
    remainingMs.value = Math.max(0, t.deadline - (Date.now() + offset))
  }

  watch(timer, (t) => {
    if (t) offset = t.serverNow - Date.now()
    update()
  }, { immediate: true })

  onMounted(() => (frame = setInterval(update, 200)))
  onBeforeUnmount(() => clearInterval(frame))

  const seconds = computed(() => Math.ceil(remainingMs.value / 1000))
  const progress = computed(() => {
    const total = (totalSec() ?? 0) * 1000
    return total ? Math.min(100, (remainingMs.value / total) * 100) : 0
  })
  const paused = computed(() => timer()?.deadline === null)

  return { seconds, progress, paused }
}
